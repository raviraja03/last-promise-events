// Capture mailbox for staging E2E runs and the local rehearsal (D30). Dependency-free.
//
//   node scripts/staging/mail-sink.mjs --smtp 2525 --http 2580 --cert cert.pem --key key.pem
//
// - SMTP on loopback with STARTTLS (the API requires TLS when SMTP_SECURE=false). AUTH PLAIN/LOGIN are
//   accepted with any credentials: this is a sink, never a relay. Nothing is delivered anywhere.
// - HTTP on loopback: GET /messages (JSON, newest last; ?to= filters), DELETE /messages clears.
// Messages live in memory only (at most 500) and vanish when the process stops. Point a staging API at
// it only for an automated E2E window: real UAT mail goes through the staging SMTP provider.
import { readFileSync } from "node:fs";
import { createServer as createHttpServer } from "node:http";
import { createServer as createTcpServer } from "node:net";
import { createSecureContext, TLSSocket } from "node:tls";

const args = Object.fromEntries(
  process.argv.slice(2).reduce((pairs, value, index, all) => {
    if (value.startsWith("--")) pairs.push([value.slice(2), all[index + 1]]);
    return pairs;
  }, []),
);
const SMTP_PORT = Number(args.smtp ?? 2525);
const HTTP_PORT = Number(args.http ?? 2580);
if (!args.cert || !args.key) {
  console.error("usage: mail-sink.mjs --cert <cert.pem> --key <key.pem> [--smtp 2525] [--http 2580]");
  process.exit(2);
}
const tlsContext = createSecureContext({ cert: readFileSync(args.cert), key: readFileSync(args.key) });
const messages = [];

function decodeQuotedPrintable(text) {
  const bytes = Buffer.from(
    text
      .replace(/=\r?\n/g, "")
      .replace(/=([0-9A-F]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16))),
    "latin1",
  );
  return bytes.toString("utf8");
}

function parseHeaders(block) {
  const headers = {};
  for (const line of block.replace(/\r?\n[ \t]+/g, " ").split(/\r?\n/)) {
    const index = line.indexOf(":");
    if (index > 0) headers[line.slice(0, index).trim().toLowerCase()] = line.slice(index + 1).trim();
  }
  return headers;
}

function decodePart(headers, body) {
  const encoding = (headers["content-transfer-encoding"] ?? "").toLowerCase();
  if (encoding === "quoted-printable") return decodeQuotedPrintable(body);
  if (encoding === "base64") return Buffer.from(body.replace(/\s+/g, ""), "base64").toString("utf8");
  return body;
}

/** The text/plain part (or the HTML part, tags stripped) and the attachment names. */
function parseMessage(raw) {
  const split = raw.search(/\r?\n\r?\n/);
  const headers = parseHeaders(raw.slice(0, split));
  const body = raw.slice(split).replace(/^\r?\n\r?\n/, "");
  const parts = [];
  const walk = (partHeaders, partBody) => {
    const type = partHeaders["content-type"] ?? "text/plain";
    const boundary = /boundary="?([^";]+)"?/i.exec(type)?.[1];
    if (/^multipart\//i.test(type) && boundary) {
      for (const chunk of partBody.split(`--${boundary}`).slice(1)) {
        if (chunk.startsWith("--")) break;
        const at = chunk.search(/\r?\n\r?\n/);
        walk(
          parseHeaders(chunk.slice(0, at)),
          chunk
            .slice(at)
            .replace(/^\r?\n\r?\n/, "")
            .replace(/\r?\n$/, ""),
        );
      }
      return;
    }
    parts.push({ type: type.split(";")[0].toLowerCase(), headers: partHeaders, body: partBody });
  };
  walk(headers, body);
  const plain = parts.find(
    (part) => part.type === "text/plain" && !/attachment/i.test(part.headers["content-disposition"] ?? ""),
  );
  const html = parts.find((part) => part.type === "text/html");
  const text = plain
    ? decodePart(plain.headers, plain.body)
    : html
      ? decodePart(html.headers, html.body).replace(/<[^>]+>/g, " ")
      : decodePart(headers, body);
  const attachments = parts
    .filter((part) => /attachment|inline/i.test(part.headers["content-disposition"] ?? "") && part !== plain)
    .map(
      (part) => /filename="?([^";]+)"?/i.exec(part.headers["content-disposition"] ?? "")?.[1] ?? part.type,
    );
  return {
    to: (headers.to ?? "").replace(/.*<([^>]+)>.*/, "$1").toLowerCase(),
    from: headers.from ?? "",
    subject: headers.subject ?? "",
    template: headers["x-lp-template"] ?? null,
    text,
    attachments,
  };
}

function smtpSession(plainSocket) {
  let socket = plainSocket;
  let secure = false;
  let buffer = "";
  let data = null;
  let rcpt = [];
  let authStep = null;
  const reply = (line) => socket.write(`${line}\r\n`);
  const onData = (chunk) => {
    buffer += chunk.toString("latin1");
    let index;
    while ((index = buffer.indexOf("\r\n")) >= 0) {
      const line = buffer.slice(0, index);
      buffer = buffer.slice(index + 2);
      if (data !== null) {
        if (line === ".") {
          const raw = Buffer.from(data.join("\r\n"), "latin1").toString("utf8");
          const parsed = parseMessage(raw);
          messages.push({ id: messages.length + 1, at: new Date().toISOString(), rcpt, ...parsed });
          if (messages.length > 500) messages.shift();
          data = null;
          rcpt = [];
          reply("250 2.0.0 queued");
        } else data.push(line.startsWith("..") ? line.slice(1) : line);
        continue;
      }
      if (authStep) {
        authStep = authStep === "user" ? "pass" : null;
        reply(authStep ? "334 UGFzc3dvcmQ6" : "235 2.7.0 accepted");
        continue;
      }
      const verb = line.slice(0, 4).toUpperCase();
      if (verb === "EHLO" || verb === "HELO") {
        socket.write(
          `250-lpe-mail-sink\r\n${secure ? "" : "250-STARTTLS\r\n"}250-AUTH PLAIN LOGIN\r\n250-8BITMIME\r\n250 SIZE 26214400\r\n`,
        );
      } else if (line.toUpperCase() === "STARTTLS" && !secure) {
        reply("220 2.0.0 ready for TLS");
        socket.removeListener("data", onData);
        const tls = new TLSSocket(socket, { isServer: true, secureContext: tlsContext });
        socket = tls;
        secure = true;
        buffer = "";
        tls.on("data", onData);
        tls.on("error", () => tls.destroy());
      } else if (verb === "AUTH") {
        if (/^AUTH LOGIN/i.test(line)) {
          authStep = "user";
          reply("334 VXNlcm5hbWU6");
        } else if (/^AUTH PLAIN \S+/i.test(line)) reply("235 2.7.0 accepted");
        else {
          authStep = "pass";
          reply("334 ");
        }
      } else if (verb === "MAIL") reply("250 2.1.0 ok");
      else if (verb === "RCPT") {
        rcpt.push((/<([^>]*)>/.exec(line)?.[1] ?? "").toLowerCase());
        reply("250 2.1.5 ok");
      } else if (verb === "DATA") {
        data = [];
        reply("354 end with <CRLF>.<CRLF>");
      } else if (verb === "RSET") {
        rcpt = [];
        reply("250 2.0.0 ok");
      } else if (verb === "NOOP") reply("250 2.0.0 ok");
      else if (verb === "QUIT") {
        reply("221 2.0.0 bye");
        socket.end();
      } else reply("502 5.5.2 not implemented");
    }
  };
  socket.on("data", onData);
  socket.on("error", () => socket.destroy());
  reply("220 lpe-mail-sink ESMTP");
}

createTcpServer(smtpSession).listen(SMTP_PORT, "127.0.0.1", () =>
  console.log(`mail sink SMTP on 127.0.0.1:${SMTP_PORT} (STARTTLS)`),
);
createHttpServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://sink");
  if (url.pathname !== "/messages") {
    res.writeHead(404).end();
    return;
  }
  if (req.method === "DELETE") {
    messages.length = 0;
    res.writeHead(204).end();
    return;
  }
  const to = url.searchParams.get("to")?.toLowerCase();
  const list = to ? messages.filter((message) => message.to === to || message.rcpt.includes(to)) : messages;
  res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(list));
}).listen(HTTP_PORT, "127.0.0.1", () =>
  console.log(`mail sink HTTP on http://127.0.0.1:${HTTP_PORT}/messages`),
);

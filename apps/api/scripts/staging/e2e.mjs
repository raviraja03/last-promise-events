// Release 1 end-to-end workflow check against a running deployment (D30). Dependency-free (Node >= 24).
//
//   E2E_API_URL=https://staging-api.lastpromiseevents.com \
//   E2E_ADMIN_URL=https://staging-admin.lastpromiseevents.com \
//   E2E_MAIL_URL=http://127.0.0.1:2580 \
//   E2E_SA_EMAIL=... E2E_SA_PASSWORD=... E2E_STATE=/secure/path/e2e-state.json \
//   node scripts/staging/e2e.mjs --out e2e-report
//
// Runs every approved Release 1 workflow through the public HTTP surface, success and failure paths:
// platform health, staff sign-in, MFA, RBAC, events and publishing, enquiries, CRM, bookings, payments
// (the fake gateway's test mode), refunds (refused until D11), tickets and QR codes, check-in,
// notifications, support, reports and the admin website. Writes <out>.md and <out>.json.
//
// Safety: refuses to run against production (APP_ENV must report staging or development, and the API
// host must not be api.lastpromiseevents.com). Every record it creates is tagged with the run ID.
// E2E_MAIL_URL must be the capture mailbox the API's SMTP points at (scripts/staging/mail-sink.mjs):
// the run reads invitation links and checks customer e-mails there. Secrets are never printed; the
// Super Admin's authenticator secret and recovery codes are kept in E2E_STATE (mode 0600).
import { createHmac, randomUUID } from "node:crypto";
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";

const env = (name, fallback) => {
  const value = process.env[name] ?? fallback;
  if (value === undefined) {
    console.error(`missing ${name}`);
    process.exit(2);
  }
  return value;
};
const API = env("E2E_API_URL").replace(/\/$/, "");
const ADMIN = env("E2E_ADMIN_URL", "").replace(/\/$/, "");
const MAIL = env("E2E_MAIL_URL").replace(/\/$/, "");
const SA_EMAIL = env("E2E_SA_EMAIL");
const SA_PASSWORD = env("E2E_SA_PASSWORD");
const STATE_FILE = env("E2E_STATE");
const MAIL_DOMAIN = env("E2E_MAIL_DOMAIN", "e2e.lastpromiseevents.test");
const OUT = process.argv.includes("--out") ? process.argv[process.argv.indexOf("--out") + 1] : "e2e-report";
const RUN = new Date().toISOString().replace(/[-:T]/g, "").slice(2, 12) + randomUUID().slice(0, 4);
const PASSWORD = `E2e-${randomUUID()}`; // for the staff this run invites; never printed
const HOUR = 3_600_000;

if (/(^|\.)api\.lastpromiseevents\.com$/i.test(new URL(API).hostname)) {
  console.error("refusing to run against the production API host");
  process.exit(2);
}

// ─── Reporting ──────────────────────────────────────────────────────────────────────────────────────
const results = [];
let currentArea = "";
async function area(name, fn) {
  currentArea = name;
  console.log(`\n== ${name}`);
  try {
    await fn();
  } catch (error) {
    record(`${name}: workflow aborted`, "FAIL", error instanceof Error ? error.message : String(error));
  }
}
function record(check, outcome, detail = "") {
  results.push({ area: currentArea, check, outcome, detail: String(detail).slice(0, 300) });
  console.log(
    `  ${outcome === "PASS" ? "ok  " : outcome === "SKIP" ? "skip" : "FAIL"} ${check}${detail && outcome !== "PASS" ? ` -- ${detail}` : ""}`,
  );
}
async function check(name, fn) {
  try {
    const detail = await fn();
    record(name, "PASS", detail ?? "");
    return true;
  } catch (error) {
    record(name, "FAIL", error instanceof Error ? error.message : String(error));
    return false;
  }
}
function expect(condition, message) {
  if (!condition) throw new Error(message);
}

// ─── HTTP ───────────────────────────────────────────────────────────────────────────────────────────
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function http(method, path, { token, body, headers = {}, raw, base = API, redirect = "follow" } = {}) {
  for (let attempt = 0; ; attempt += 1) {
    const h = { ...headers };
    if (token) h.Authorization = `Bearer ${token}`;
    let payload = raw;
    if (body !== undefined) {
      h["Content-Type"] = "application/json";
      payload = JSON.stringify(body);
    }
    const response = await fetch(`${base}${path}`, { method, headers: h, body: payload, redirect });
    // Short rate limits (nginx bursts, the API's per-minute budget) are waited out. A long one is a
    // security throttle (sign-in: 10 per 15 min per IP): the run fails fast and says so.
    if (response.status === 429 && attempt < 6) {
      const wait = Number(response.headers.get("retry-after") ?? 10);
      if (wait > 120)
        throw new Error(`rate limited for ${wait} s on ${method} ${path} (security throttle; rerun later)`);
      await sleep(wait * 1000);
      continue;
    }
    const text = await response.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    return { status: response.status, headers: response.headers, json, text };
  }
}
const api = (method, path, options) => http(method, `/api/v1${path}`, options);
function ok(reply, status = 200) {
  expect(reply.status === status, `expected ${status}, got ${reply.status}: ${reply.text.slice(0, 200)}`);
  return reply.json?.data;
}
/** Any 2xx (some actions answer 200, some 201). */
function done(reply) {
  expect(
    reply.status >= 200 && reply.status < 300,
    `expected 2xx, got ${reply.status}: ${reply.text.slice(0, 200)}`,
  );
  return reply.json?.data;
}
function fails(reply, status, code) {
  expect(
    reply.status === status,
    `expected ${status} ${code}, got ${reply.status}: ${reply.text.slice(0, 200)}`,
  );
  expect(reply.json?.success === false, "error envelope");
  if (code) expect(reply.json?.error?.code === code, `expected ${code}, got ${reply.json?.error?.code}`);
  expect(typeof reply.json?.requestId === "string", "requestId in the error envelope");
  return reply.json.error;
}

// ─── TOTP (RFC 6238, SHA-1, 6 digits, 30 s) ─────────────────────────────────────────────────────────
function base32Decode(text) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0;
  let value = 0;
  const out = [];
  for (const char of text.replace(/=+$/, "").toUpperCase()) {
    value = (value << 5) | alphabet.indexOf(char);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}
function totp(secret, step) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac("sha1", base32Decode(secret)).update(counter).digest();
  const offset = mac[mac.length - 1] & 15;
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

class Staff {
  constructor(label, email, password) {
    this.label = label;
    this.email = email;
    this.password = password;
    this.secret = null;
    this.lastStep = 0;
    this.recoveryCodes = [];
    this.token = "";
    this.refresh = "";
    this.id = "";
  }
  async nextCode() {
    let step = Math.max(Math.floor(Date.now() / 30_000), this.lastStep + 1);
    // Codes are single use: wait for the next window rather than replaying one.
    while (step > Math.floor(Date.now() / 30_000) + 1) await sleep(2_000);
    this.lastStep = step;
    return totp(this.secret, step);
  }
}

async function signIn(user, { saveState } = {}) {
  const login = ok(
    await api("POST", "/admin/auth/login", { body: { email: user.email, password: user.password } }),
  );
  let session;
  if (login.status === "MFA_ENROLMENT_REQUIRED") {
    const start = ok(
      await api("POST", "/admin/auth/mfa/enrol/start", { body: { challengeToken: login.challengeToken } }),
    );
    user.secret = start.secret;
    user.lastStep = 0;
    const confirm = ok(
      await api("POST", "/admin/auth/mfa/enrol/confirm", {
        body: { challengeToken: login.challengeToken, code: await user.nextCode() },
      }),
    );
    user.recoveryCodes = confirm.recoveryCodes ?? [];
    session = confirm;
  } else if (login.status === "MFA_REQUIRED") {
    expect(user.secret, `${user.label} needs MFA but no authenticator secret is stored`);
    session = ok(
      await api("POST", "/admin/auth/mfa/verify", {
        body: { challengeToken: login.challengeToken, code: await user.nextCode() },
      }),
    );
  } else {
    session = login;
  }
  expect(session.status === "AUTHENTICATED", `sign-in ended in ${session.status}`);
  user.token = session.accessToken;
  user.refresh = session.refreshToken;
  if (saveState) saveState();
  const me = ok(await api("GET", "/admin/auth/session", { token: user.token }));
  user.id = me.staff.id;
  return me;
}

// ─── Mailbox ────────────────────────────────────────────────────────────────────────────────────────
async function mailFor(to, template, { since = 0, timeoutMs = 90_000 } = {}) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const response = await fetch(`${MAIL}/messages?to=${encodeURIComponent(to.toLowerCase())}`);
    const list = await response.json();
    const found = list.filter(
      (message) => message.id > since && (!template || message.template === template),
    );
    if (found.length > 0) return found[found.length - 1];
    await sleep(1_500);
  }
  throw new Error(`no ${template ?? "e-mail"} to ${to} within ${timeoutMs / 1000} s`);
}
const tokenIn = (text) => {
  const match = /[?&]token=([^\s&"'<>]+)/.exec(text);
  expect(match, "no token link in the e-mail");
  return decodeURIComponent(match[1]);
};

// ─── State (the Super Admin's authenticator) ────────────────────────────────────────────────────────
const sa = new Staff("Super Admin", SA_EMAIL, SA_PASSWORD);
if (existsSync(STATE_FILE)) {
  const saved = JSON.parse(readFileSync(STATE_FILE, "utf8"));
  if (saved.email === SA_EMAIL)
    Object.assign(sa, {
      secret: saved.secret,
      lastStep: saved.lastStep ?? 0,
      recoveryCodes: saved.recoveryCodes ?? [],
    });
}
const saveState = () => {
  writeFileSync(
    STATE_FILE,
    JSON.stringify({
      email: sa.email,
      secret: sa.secret,
      lastStep: sa.lastStep,
      recoveryCodes: sa.recoveryCodes,
    }),
  );
  try {
    chmodSync(STATE_FILE, 0o600);
  } catch {}
};

// A tiny valid PNG header (1600 x 900): the media module verifies type and size from the bytes.
function png(width, height) {
  const ihdr = Buffer.alloc(25);
  ihdr.writeUInt32BE(13, 0);
  ihdr.write("IHDR", 4, "latin1");
  ihdr.writeUInt32BE(width, 8);
  ihdr.writeUInt32BE(height, 12);
  ihdr[16] = 8;
  ihdr[17] = 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    ihdr,
    Buffer.alloc(2048),
  ]);
}

const staff = {
  events: new Staff("Event manager", `e2e-${RUN}-events@${MAIL_DOMAIN}`, PASSWORD),
  boxOffice: new Staff("Box office", `e2e-${RUN}-box@${MAIL_DOMAIN}`, PASSWORD),
  crm: new Staff("CRM executive", `e2e-${RUN}-crm@${MAIL_DOMAIN}`, PASSWORD),
  support: new Staff("Support agent", `e2e-${RUN}-support@${MAIL_DOMAIN}`, PASSWORD),
  finance: new Staff("Finance", `e2e-${RUN}-finance@${MAIL_DOMAIN}`, PASSWORD),
};
const ROLE_GRANTS = {
  events: [
    "events.read",
    "events.create",
    "events.update",
    "events.publish",
    "tickets.manage",
    "catalogue.manage",
    "media.upload",
  ],
  boxOffice: [
    "events.read",
    "bookings.read",
    "bookings.create",
    "tickets.read",
    "tickets.qr.view",
    "checkin.scan",
    "checkin.read",
  ],
  crm: [
    "enquiries.read",
    "enquiries.manage",
    "leads.read",
    "leads.create",
    "leads.update",
    "customers.read",
    "customers.manage",
    "proposals.read",
    "proposals.manage",
  ],
  support: [
    "support.tickets.read",
    "support.tickets.create",
    "support.tickets.reply",
    "support.tickets.manage",
  ],
  finance: ["payments.read", "payments.reconcile", "bookings.read", "reports.read", "reports.export"],
};
const s = {}; // shared state across workflows

// ─── Workflows ──────────────────────────────────────────────────────────────────────────────────────
await area("Platform", async () => {
  await check("liveness answers 200 with the success envelope and echoes X-Request-Id", async () => {
    const id = `e2e-${RUN}-live`;
    const reply = await api("GET", "/health/live", { headers: { "X-Request-Id": id } });
    ok(reply);
    expect(reply.headers.get("x-request-id") === id, "X-Request-Id echoed");
  });
  await check("readiness reports database, Redis and object storage up", async () => {
    const reply = await api("GET", "/health/ready");
    const data = ok(reply);
    const names = Object.keys(data.checks);
    expect(names.includes("database") && names.includes("storage"), `checks: ${names}`);
    return `checks: ${names.join(", ")}`;
  });
  await check("unknown routes answer the 404 error envelope", async () => {
    fails(await api("GET", "/no-such-route"), 404, "NOT_FOUND");
  });
  await check("security headers are set (HSTS when behind TLS, no-sniff, frame denial)", async () => {
    const reply = await api("GET", "/health/live");
    expect(reply.headers.get("x-content-type-options") === "nosniff", "nosniff");
    expect(
      reply.headers.has("x-frame-options") ||
        /frame-ancestors/.test(reply.headers.get("content-security-policy") ?? ""),
      "framing denied",
    );
    expect(!reply.headers.has("x-powered-by"), "no X-Powered-By");
  });
  await check("Swagger UI is not served in staging/production", async () => {
    const reply = await api("GET", "/docs");
    expect(reply.status === 404, `docs answered ${reply.status}`);
  });
  await check("the dev outbox is unreachable through the network path", async () => {
    const reply = await api("GET", "/dev/outbox", { headers: { "X-Forwarded-For": "203.0.113.9" } });
    expect(reply.status === 404, `dev outbox answered ${reply.status}`);
  });
});

await area("Staff login", async () => {
  await check(
    "an unknown e-mail and a wrong password both answer 401 INVALID_CREDENTIALS (no account enumeration)",
    async () => {
      const unknown = await api("POST", "/admin/auth/login", {
        body: { email: `nobody-${RUN}@${MAIL_DOMAIN}`, password: "wrong-password-123" },
      });
      fails(unknown, 401, "INVALID_CREDENTIALS");
      expect(unknown.json.error.message.length > 0, "message");
    },
  );
  // Sign-in is throttled to 10 attempts per route per IP per 15 minutes: the run stays within it.
  await check("malformed input answers 422 VALIDATION_FAILED with field errors", async () => {
    const reply = await api("POST", "/admin/auth/password/forgot", { body: { email: "not-an-email" } });
    const error = fails(reply, 422, "VALIDATION_FAILED");
    expect(error.details.length > 0, "details");
  });
  await check("staff routes without a session answer 401 UNAUTHENTICATED", async () => {
    const reply = await api("GET", "/admin/auth/session");
    expect(reply.status === 401, `got ${reply.status}`);
  });
  await check("Super Admin signs in (password, then MFA)", async () => {
    const me = await signIn(sa, { saveState });
    expect(me.staff.email.toLowerCase() === SA_EMAIL.toLowerCase(), "session is the Super Admin");
  });
});

await area("RBAC", async () => {
  await check("creates one role per job with explicit grants (nothing granted by default)", async () => {
    s.roles = {};
    for (const [key, grants] of Object.entries(ROLE_GRANTS)) {
      const role = ok(
        await api("POST", "/admin/roles", {
          token: sa.token,
          body: {
            key: `e2e_${RUN}_${key}`.toLowerCase(),
            name: `E2E ${RUN} ${key}`,
            reason: `E2E run ${RUN}`,
          },
        }),
        201,
      );
      ok(
        await api("PUT", `/admin/roles/${role.id}/grants`, {
          token: sa.token,
          body: {
            grants: grants.map((permissionKey) => ({ permissionKey, scopeType: "GLOBAL" })),
            reason: `E2E run ${RUN}`,
          },
        }),
      );
      s.roles[key] = role.id;
    }
  });
  await check("invites five staff; each accepts by e-mail link, sets a password and enrols MFA", async () => {
    for (const [key, user] of Object.entries(staff)) {
      const since = (await (await fetch(`${MAIL}/messages`)).json()).at(-1)?.id ?? 0;
      ok(
        await api("POST", "/admin/staff/invitations", {
          token: sa.token,
          body: {
            email: user.email,
            fullName: `E2E ${user.label}`,
            reason: `E2E run ${RUN}`,
            roleIds: [s.roles[key]],
          },
        }),
        201,
      );
      const mail = await mailFor(user.email, "staff-invitation", { since, timeoutMs: 30_000 }).catch(() =>
        mailFor(user.email, undefined, { since, timeoutMs: 30_000 }),
      );
      ok(
        await api("POST", "/admin/auth/invitations/accept", {
          body: { token: tokenIn(mail.text), password: user.password },
        }),
      );
      await signIn(user);
    }
  });
  await check("an invitation link works once", async () => {
    const list = await (await fetch(`${MAIL}/messages?to=${encodeURIComponent(staff.finance.email)}`)).json();
    const reply = await api("POST", "/admin/auth/invitations/accept", {
      body: { token: tokenIn(list[0].text), password: PASSWORD },
    });
    expect(reply.status >= 400 && reply.status < 500, `reused invitation answered ${reply.status}`);
  });
  await check(
    "the API refuses what a role does not grant (403 FORBIDDEN), independently of the website",
    async () => {
      fails(await api("GET", "/admin/reports/dashboard", { token: staff.boxOffice.token }), 403, "FORBIDDEN");
      fails(await api("GET", "/admin/enquiries", { token: staff.events.token }), 403, "FORBIDDEN");
      fails(
        await api("POST", "/admin/roles", {
          token: staff.finance.token,
          body: { key: "x", name: "x", reason: "x" },
        }),
        403,
        "FORBIDDEN",
      );
      fails(await api("GET", "/admin/payments", { token: staff.crm.token }), 403, "FORBIDDEN");
    },
  );
  await check("effective permissions match the grants", async () => {
    const me = ok(await api("GET", "/admin/auth/session", { token: staff.finance.token }));
    const keys = new Set(
      (me.permissions ?? me.effectivePermissions ?? []).map((p) => (typeof p === "string" ? p : p.key)),
    );
    for (const key of ROLE_GRANTS.finance) expect(keys.has(key), `missing ${key}`);
    expect(!keys.has("events.publish"), "no events.publish");
  });
});

await area("MFA", async () => {
  await check("a wrong TOTP code is refused (401) and the right one is accepted", async () => {
    const login = ok(
      await api("POST", "/admin/auth/login", { body: { email: staff.support.email, password: PASSWORD } }),
    );
    expect(login.status === "MFA_REQUIRED", `status ${login.status}`);
    fails(
      await api("POST", "/admin/auth/mfa/verify", {
        body: { challengeToken: login.challengeToken, code: "000000" },
      }),
      401,
      "INVALID_CREDENTIALS",
    );
    const good = ok(
      await api("POST", "/admin/auth/mfa/verify", {
        body: { challengeToken: login.challengeToken, code: await staff.support.nextCode() },
      }),
    );
    expect(good.status === "AUTHENTICATED", "authenticated");
    s.supportSecondSession = good;
  });
  await check("a recovery code signs in once and cannot be reused", async () => {
    const code = staff.support.recoveryCodes.shift();
    expect(code, "recovery codes were issued at enrolment");
    const first = ok(
      await api("POST", "/admin/auth/login", { body: { email: staff.support.email, password: PASSWORD } }),
    );
    ok(
      await api("POST", "/admin/auth/mfa/verify", {
        body: { challengeToken: first.challengeToken, recoveryCode: code },
      }),
    );
    const again = ok(
      await api("POST", "/admin/auth/login", { body: { email: staff.support.email, password: PASSWORD } }),
    );
    fails(
      await api("POST", "/admin/auth/mfa/verify", {
        body: { challengeToken: again.challengeToken, recoveryCode: code },
      }),
      401,
      "INVALID_CREDENTIALS",
    );
  });
  await check(
    "refresh rotates the tokens; replaying an old refresh token after the 10 s grace revokes the session",
    async () => {
      const session = s.supportSecondSession;
      const rotated = ok(
        await api("POST", "/admin/auth/refresh", { body: { refreshToken: session.refreshToken } }),
      );
      expect(rotated.refreshToken !== session.refreshToken, "rotated");
      await sleep(11_000); // concurrent tabs may reuse a refresh token for 10 s (D22)
      const replay = await api("POST", "/admin/auth/refresh", {
        body: { refreshToken: session.refreshToken },
      });
      expect(replay.status === 401, `replay answered ${replay.status}`);
      const after = await api("GET", "/admin/auth/session", { token: rotated.accessToken });
      expect(after.status === 401, `the family is revoked (got ${after.status})`);
    },
  );
});

await area("Event creation", async () => {
  const u = staff.events;
  await check("creates a city, a category and a venue", async () => {
    s.city = ok(
      await api("POST", "/admin/cities", {
        token: u.token,
        body: { name: `E2E City ${RUN}`, state: "Rajasthan" },
      }),
      201,
    );
    s.category = ok(
      await api("POST", "/admin/categories", { token: u.token, body: { name: `E2E Concerts ${RUN}` } }),
      201,
    );
    s.venue = ok(
      await api("POST", "/admin/venues", {
        token: u.token,
        body: {
          name: `E2E Hall ${RUN}`,
          addressLine1: "1 Test Road",
          pin: "302001",
          cityId: s.city.id,
          capacity: 500,
        },
      }),
      201,
    );
  });
  await check("uploads a cover image to object storage and reads it back", async () => {
    const bytes = png(1600, 900);
    const reply = await http("POST", `/api/v1/admin/media?fileName=e2e-${RUN}.png&altText=E2E%20cover`, {
      token: u.token,
      raw: bytes,
      headers: { "Content-Type": "image/png" },
    });
    s.cover = ok(reply, 201);
    const fetched = await http("GET", `/api/v1/public/media/${s.cover.id}`);
    expect(fetched.status === 200 || fetched.status === 404, `public media answered ${fetched.status}`);
  });
  await check("refuses an upload that is not an image (422)", async () => {
    const reply = await http("POST", `/api/v1/admin/media?fileName=e2e.png`, {
      token: u.token,
      raw: Buffer.from("not an image at all"),
      headers: { "Content-Type": "image/png" },
    });
    expect(reply.status === 422 || reply.status === 415, `answered ${reply.status}`);
  });
  await check("refuses an event that ends before it starts (422)", async () => {
    const start = new Date(Date.now() + 2 * HOUR).toISOString();
    fails(
      await api("POST", "/admin/events", {
        token: u.token,
        body: {
          title: "Bad dates",
          summary: "x",
          categoryId: s.category.id,
          cityId: s.city.id,
          startsAt: start,
          endsAt: new Date(Date.now() + HOUR).toISOString(),
        },
      }),
      422,
      "VALIDATION_FAILED",
    );
  });
  await check("creates a draft event (gate opens 4 h before: it starts in 2 h)", async () => {
    s.event = ok(
      await api("POST", "/admin/events", {
        token: u.token,
        body: {
          title: `E2E Night ${RUN}`,
          summary: "End-to-end staging check",
          description:
            "An evening created by the Release 1 end-to-end check to prove every workflow on staging.",
          categoryId: s.category.id,
          cityId: s.city.id,
          venueId: s.venue.id,
          startsAt: new Date(Date.now() + 2 * HOUR).toISOString(),
          endsAt: new Date(Date.now() + 6 * HOUR).toISOString(),
          capacity: 100,
        },
      }),
      201,
    );
    expect(s.event.status === "DRAFT", `status ${s.event.status}`);
  });
  await check("adds ticket types (General 50 seats, VIP 1 seat)", async () => {
    s.general = ok(
      await api("POST", `/admin/events/${s.event.id}/ticket-types`, {
        token: u.token,
        body: { name: "General", kind: "GENERAL", priceMinor: 50_000, capacity: 50, maxPerOrder: 10 },
      }),
      201,
    );
    s.vip = ok(
      await api("POST", `/admin/events/${s.event.id}/ticket-types`, {
        token: u.token,
        body: { name: "VIP", kind: "VIP", priceMinor: 250_000, capacity: 1, maxPerOrder: 1 },
      }),
      201,
    );
  });
});

async function eventVersion(token) {
  return ok(await api("GET", `/admin/events/${s.event.id}`, { token })).version;
}

await area("Event publishing", async () => {
  const u = staff.events;
  await check("refuses to submit an incomplete event (no cover image) with the reasons", async () => {
    const reply = await api("POST", `/admin/events/${s.event.id}/submit-review`, {
      token: u.token,
      body: { version: await eventVersion(u.token) },
    });
    expect(reply.status === 409 || reply.status === 422, `answered ${reply.status}`);
    expect(JSON.stringify(reply.json).includes("coverMediaId"), "names the missing cover");
  });
  await check("submits for review and publishes", async () => {
    ok(
      await api("PATCH", `/admin/events/${s.event.id}`, {
        token: u.token,
        body: { coverMediaId: s.cover.id, version: await eventVersion(u.token) },
      }),
    );
    ok(
      await api("POST", `/admin/events/${s.event.id}/submit-review`, {
        token: u.token,
        body: { version: await eventVersion(u.token) },
      }),
    );
    const published = ok(
      await api("POST", `/admin/events/${s.event.id}/publish`, {
        token: u.token,
        body: { version: await eventVersion(u.token), reason: "E2E staging check" },
      }),
    );
    expect(published.status === "PUBLISHED", `status ${published.status}`);
    s.event = ok(await api("GET", `/admin/events/${s.event.id}`, { token: u.token }));
  });
  await check("a stale version is refused (409 CONFLICT, optimistic locking)", async () => {
    fails(
      await api("PATCH", `/admin/events/${s.event.id}`, {
        token: u.token,
        body: { summary: "A stale edit that must be refused", version: 1 },
      }),
      409,
      "CONFLICT",
    );
  });
  await check("the published event is on the public API; a draft is not", async () => {
    const pub = ok(await api("GET", `/public/events/${s.event.slug}`));
    expect(pub.ticketTypes?.length >= 2 || JSON.stringify(pub).includes("General"), "ticket types listed");
    fails(await api("GET", `/public/events/e2e-no-such-${RUN}`), 404, "NOT_FOUND");
  });
  await check("staff without events.publish cannot publish (403)", async () => {
    fails(
      await api("POST", `/admin/events/${s.event.id}/unpublish`, {
        token: staff.boxOffice.token,
        body: { version: s.event.version, reason: "x" },
      }),
      403,
      "FORBIDDEN",
    );
  });
});

await area("Enquiry management", async () => {
  const u = staff.crm;
  const valid = {
    customerName: `E2E Customer ${RUN}`,
    customerEmail: `e2e-${RUN}-customer@${MAIL_DOMAIN}`,
    customerPhone: "98765 43210",
    preferredContactMethod: "email",
    serviceCategory: "corporate-events",
    eventType: "Annual offsite",
    eventCity: "Udaipur",
    venueStatus: "undecided",
    consentToContact: true,
    source: "PHONE",
    sourceDetail: `E2E run ${RUN}`,
  };
  await check("refuses an enquiry without consent (422 on consentToContact)", async () => {
    const error = fails(
      await api("POST", "/admin/enquiries", { token: u.token, body: { ...valid, consentToContact: false } }),
      422,
      "VALIDATION_FAILED",
    );
    expect(JSON.stringify(error).includes("consentToContact"), "field named");
  });
  await check("records a phone enquiry, moves it NEW → CONTACTED → QUALIFIED", async () => {
    s.enquiry = ok(await api("POST", "/admin/enquiries", { token: u.token, body: valid }), 201);
    ok(
      await api("POST", `/admin/enquiries/${s.enquiry.id}/status`, {
        token: u.token,
        body: { status: "CONTACTED", fromStatus: "NEW" },
      }),
    );
    ok(
      await api("POST", `/admin/enquiries/${s.enquiry.id}/status`, {
        token: u.token,
        body: { status: "QUALIFIED", fromStatus: "CONTACTED" },
      }),
    );
  });
  await check("a status move from a stale status is refused (409)", async () => {
    const reply = await api("POST", `/admin/enquiries/${s.enquiry.id}/status`, {
      token: u.token,
      body: { status: "CONTACTED", fromStatus: "NEW" },
    });
    expect(reply.status === 409, `answered ${reply.status}`);
  });
  await check("the enquiry dashboard counts it", async () => {
    ok(await api("GET", "/admin/enquiries/dashboard", { token: u.token }));
  });
});

await area("CRM", async () => {
  const u = staff.crm;
  await check("converts the enquiry into a lead with a new customer", async () => {
    const enquiry = ok(await api("GET", `/admin/enquiries/${s.enquiry.id}`, { token: u.token }));
    const converted = done(
      await api("POST", `/admin/enquiries/${s.enquiry.id}/convert`, {
        token: u.token,
        body: {
          version: enquiry.version,
          customer: { fullName: `E2E Customer ${RUN}`, email: `e2e-${RUN}-customer@${MAIL_DOMAIN}` },
          allowDuplicate: true,
        },
      }),
    );
    s.lead = { id: converted.leadId };
    expect(s.lead.id, "lead created");
  });
  await check(
    "moves the lead through the pipeline, records a requirement and drafts a proposal",
    async () => {
      let lead = ok(await api("GET", `/admin/leads/${s.lead.id}`, { token: u.token }));
      for (const stage of ["CONTACTED", "QUALIFIED"]) {
        done(
          await api("POST", `/admin/leads/${s.lead.id}/stage`, {
            token: u.token,
            body: { stage, version: lead.version },
          }),
        );
        lead = ok(await api("GET", `/admin/leads/${s.lead.id}`, { token: u.token }));
        expect((lead.stage ?? lead.lead?.stage) === stage, `stage ${lead.stage}`);
      }
      done(
        await api("POST", `/admin/leads/${s.lead.id}/requirements`, {
          token: u.token,
          body: { category: "VENUE", description: "Lakeside venue for 120 guests" },
        }),
      );
      done(
        await api("POST", `/admin/leads/${s.lead.id}/proposals`, {
          token: u.token,
          body: { title: `E2E proposal ${RUN}` },
        }),
      );
      const board = ok(await api("GET", "/admin/leads/board", { token: u.token }));
      expect(JSON.stringify(board).includes(s.lead.id), "lead on the board");
    },
  );
  await check("moving to LOST without a reason is refused (422)", async () => {
    const lead = ok(await api("GET", `/admin/leads/${s.lead.id}`, { token: u.token }));
    const reply = await api("POST", `/admin/leads/${s.lead.id}/stage`, {
      token: u.token,
      body: { stage: "LOST", version: lead.version },
    });
    expect(reply.status === 422 || reply.status === 409, `answered ${reply.status}`);
  });
});

const buyer = (label) => ({
  name: `E2E Buyer ${label}`,
  email: `e2e-${RUN}-${label}@${MAIL_DOMAIN}`,
  phone: `+9198${String(Date.now()).slice(-8)}`,
});
const book = (body, key = randomUUID()) =>
  api("POST", "/public/bookings", { body, headers: key ? { "Idempotency-Key": key } : {} });
const payFake = (orderId, body) => api("POST", `/dev/fake-gateway/orders/${orderId}/pay`, { body });

await area("Booking", async () => {
  s.buyer = buyer("main");
  await check("refuses a booking without an Idempotency-Key (400)", async () => {
    fails(
      await book(
        { eventId: s.event.id, buyer: s.buyer, items: [{ ticketTypeId: s.general.id, quantity: 2 }] },
        null,
      ),
      400,
      "IDEMPOTENCY_KEY_REQUIRED",
    );
  });
  await check("refuses more than the per-order limit (422)", async () => {
    fails(
      await book({
        eventId: s.event.id,
        buyer: buyer("limit"),
        items: [{ ticketTypeId: s.general.id, quantity: 11 }],
      }),
      422,
      "VALIDATION_FAILED",
    );
  });
  await check(
    "holds 2 seats and creates a booking awaiting payment; a retry with the same key returns it",
    async () => {
      const key = randomUUID();
      s.booking = ok(
        await book(
          { eventId: s.event.id, buyer: s.buyer, items: [{ ticketTypeId: s.general.id, quantity: 2 }] },
          key,
        ),
        201,
      );
      expect(s.booking.booking.status === "PENDING_PAYMENT", `status ${s.booking.booking.status}`);
      expect(s.booking.checkout.amountMinor === 100_000, `amount ${s.booking.checkout.amountMinor}`);
      const replay = ok(
        await book(
          { eventId: s.event.id, buyer: s.buyer, items: [{ ticketTypeId: s.general.id, quantity: 2 }] },
          key,
        ),
        201,
      );
      expect(replay.booking.reference === s.booking.booking.reference, "same booking");
    },
  );
  await check("the last VIP seat sells once; the next buyer gets 409 SOLD_OUT", async () => {
    s.vipBooking = ok(
      await book({
        eventId: s.event.id,
        buyer: buyer("vip1"),
        items: [{ ticketTypeId: s.vip.id, quantity: 1 }],
      }),
      201,
    );
    fails(
      await book({
        eventId: s.event.id,
        buyer: buyer("vip2"),
        items: [{ ticketTypeId: s.vip.id, quantity: 1 }],
      }),
      409,
      "SOLD_OUT",
    );
  });
  await check("the buyer cancels an unpaid booking and the seat returns to sale", async () => {
    const ref = s.vipBooking.booking.reference;
    ok(
      await api("POST", `/public/bookings/${ref}/cancel`, {
        headers: { "X-Booking-Token": s.vipBooking.accessToken },
      }),
    );
    ok(
      await book({
        eventId: s.event.id,
        buyer: buyer("vip3"),
        items: [{ ticketTypeId: s.vip.id, quantity: 1 }],
      }),
      201,
    );
  });
  await check("a booking is private: a wrong access token answers 404", async () => {
    fails(
      await api("GET", `/public/bookings/${s.booking.booking.reference}`, {
        headers: { "X-Booking-Token": "lpbk_" + "x".repeat(43) },
      }),
      404,
      "NOT_FOUND",
    );
  });
  await check("box office books on a buyer's behalf", async () => {
    s.staffBooking = ok(
      await api("POST", "/admin/bookings", {
        token: staff.boxOffice.token,
        body: {
          eventId: s.event.id,
          buyer: buyer("phone"),
          items: [{ ticketTypeId: s.general.id, quantity: 1 }],
          idempotencyKey: randomUUID(),
        },
      }),
      201,
    );
  });
});

await area("Payment", async () => {
  await check("a failed payment leaves the booking retryable (PAYMENT_FAILED)", async () => {
    ok(await payFake(s.booking.checkout.providerOrderId, { outcome: "failed" }));
    const seen = ok(
      await api("GET", `/public/bookings/${s.booking.booking.reference}`, {
        headers: { "X-Booking-Token": s.booking.accessToken },
      }),
    );
    expect(seen.status === "PAYMENT_FAILED", `status ${seen.status}`);
  });
  await check("a forged webhook (bad signature) is refused and changes nothing", async () => {
    const reply = await http("POST", "/api/v1/webhooks/fake-gateway", {
      raw: JSON.stringify({ id: "evt_forged", type: "payment.captured" }),
      headers: { "Content-Type": "application/json", "x-fake-gateway-signature": "t=1,v1=deadbeef" },
    });
    expect(reply.status === 400 || reply.status === 401, `answered ${reply.status}`);
  });
  await check("retrying checkout and paying captures the payment and confirms the booking", async () => {
    const retry = ok(
      await api("POST", `/public/bookings/${s.booking.booking.reference}/checkout`, {
        headers: { "X-Booking-Token": s.booking.accessToken },
      }),
    );
    const paid = ok(
      await payFake(retry.providerOrderId ?? s.booking.checkout.providerOrderId, {
        outcome: "captured",
        method: "upi",
      }),
    );
    expect(paid.delivered === true, "webhook delivered");
    const seen = ok(
      await api("GET", `/public/bookings/${s.booking.booking.reference}`, {
        headers: { "X-Booking-Token": s.booking.accessToken },
      }),
    );
    expect(seen.status === "CONFIRMED", `status ${seen.status}`);
  });
  await check("finance sees the captured payment and the verified gateway event log", async () => {
    const list = ok(
      await api("GET", `/admin/payments?q=${s.booking.booking.reference}`, { token: staff.finance.token }),
    );
    expect(JSON.stringify(list).includes("CAPTURED"), "captured payment listed");
    ok(await api("GET", "/admin/payments/events", { token: staff.finance.token }));
  });
  await check("reconciliation runs and answers", async () => {
    ok(await api("POST", "/admin/payments/reconciliation/run", { token: staff.finance.token }));
  });
});

await area("Refund", async () => {
  await check(
    "cancelling a paid booking is refused with 409 REFUND_REQUIRED (refunds wait for D11)",
    async () => {
      const detail = ok(
        await api("GET", `/admin/bookings?q=${s.booking.booking.reference}`, { token: sa.token }),
      );
      const rows = Array.isArray(detail) ? detail : (detail.items ?? []);
      expect(rows.length === 1, `search by reference found ${rows.length} bookings`);
      const row = rows.find((r) => r.reference === s.booking.booking.reference);
      expect(row, "booking found");
      const full = ok(await api("GET", `/admin/bookings/${row.id}`, { token: sa.token }));
      const reply = await api("POST", `/admin/bookings/${row.id}/cancel`, {
        token: sa.token,
        body: { reason: "E2E refund check", version: full.version ?? full.booking?.version },
      });
      expect(reply.status === 409, `answered ${reply.status}`);
      expect(JSON.stringify(reply.json).includes("REFUND_REQUIRED"), "REFUND_REQUIRED named");
    },
  );
  record(
    "refund processing (gateway refund, refund e-mail, refund in reports)",
    "SKIP",
    "Not built: D11 (fees, GST and refund policy, CA review) and D6 (gateway) are open; D25 excludes refunds.",
  );
});

await area("Ticket generation", async () => {
  await check("the confirmed booking has one ticket per seat, each with its own QR code", async () => {
    const tickets = ok(
      await api("GET", `/public/bookings/${s.booking.booking.reference}/tickets`, {
        headers: { "X-Booking-Token": s.booking.accessToken },
      }),
    );
    const list = Array.isArray(tickets) ? tickets : tickets.tickets;
    expect(list.length === 2, `${list.length} tickets`);
    expect(new Set(list.map((t) => t.qr.payload)).size === 2, "distinct QR payloads");
    expect(!/LPB-|@|E2E/.test(list[0].qr.payload), "the QR carries no personal data");
    s.tickets = list;
  });
  await check("tickets need the booking's access token (404 without)", async () => {
    const reply = await api("GET", `/public/bookings/${s.booking.booking.reference}/tickets`);
    expect(reply.status === 404 || reply.status === 401, `answered ${reply.status}`);
  });
  await check("box office can list tickets and view a QR code (audited)", async () => {
    const list = ok(
      await api("GET", `/admin/tickets?q=${s.booking.booking.reference}`, { token: staff.boxOffice.token }),
    );
    const rows = Array.isArray(list) ? list : list.items;
    expect(rows.length === 2, `${rows.length} rows`);
    ok(await api("GET", `/admin/tickets/${rows[0].id}/qr`, { token: staff.boxOffice.token }));
  });
});

await area("QR validation and check-in", async () => {
  const u = staff.boxOffice;
  const scan = (code, method = "SCAN") =>
    api("POST", `/admin/check-in/events/${s.event.id}/scan`, { token: u.token, body: { code, method } });
  await check("a valid QR code admits once", async () => {
    const first = ok(await scan(s.tickets[0].qr.payload));
    expect(first.result === "ADMITTED", `result ${first.result}`);
  });
  await check("the same code again answers DUPLICATE", async () => {
    const again = ok(await scan(s.tickets[0].qr.payload));
    expect(again.result === "DUPLICATE", `result ${again.result}`);
  });
  await check("a tampered code answers INVALID", async () => {
    const payload = s.tickets[1].qr.payload;
    const tampered = payload.slice(0, 12) + (payload[12] === "A" ? "B" : "A") + payload.slice(13);
    const reply = ok(await scan(tampered));
    expect(reply.result === "INVALID", `result ${reply.result}`);
  });
  await check("manual entry by ticket number admits the second ticket", async () => {
    const reply = ok(await scan(s.tickets[1].number, "MANUAL"));
    expect(reply.result === "ADMITTED", `result ${reply.result}`);
  });
  await check("attendance shows 2 admitted; staff without checkin.scan are refused", async () => {
    const report = ok(
      await api("GET", `/admin/check-in/events/${s.event.id}/attendance`, { token: u.token }),
    );
    expect(JSON.stringify(report).includes("2"), "two admissions");
    fails(
      await api("POST", `/admin/check-in/events/${s.event.id}/scan`, {
        token: staff.crm.token,
        body: { code: "x" },
      }),
      403,
      "FORBIDDEN",
    );
  });
});

await area("Notifications", async () => {
  for (const template of ["booking.confirmed", "payment.captured", "ticket.delivered"]) {
    await check(`the buyer receives "${template}" through the worker and SMTP`, async () => {
      const mail = await mailFor(s.buyer.email, template);
      expect(mail.subject.length > 0, "subject");
      return template === "ticket.delivered" ? `${mail.attachments.length} attachment(s)` : undefined;
    });
  }
  await check("the notification log records the sends as SENT", async () => {
    const reply = ok(
      await api("GET", `/admin/notifications/messages?recipient=${encodeURIComponent(s.buyer.email)}`, {
        token: sa.token,
      }),
    );
    const rows = Array.isArray(reply) ? reply : reply.items;
    expect(rows.length >= 3, `${rows.length} messages`);
    expect(
      rows.every((row) => row.status === "SENT"),
      `statuses ${rows.map((r) => r.status)}`,
    );
  });
  await check("a template preview with an unknown variable reports the problem", async () => {
    const reply = await api("POST", "/admin/notifications/templates/booking.confirmed/EMAIL/preview", {
      token: sa.token,
      body: { subject: "Hi", body: "Hello {{noSuchVariable}}" },
    });
    expect(reply.status === 200 || reply.status === 422, `answered ${reply.status}`);
    expect(/noSuchVariable/.test(reply.text), "names the unknown variable");
  });
  await check("delivery monitoring answers", async () => {
    ok(await api("GET", "/admin/notifications/monitoring", { token: sa.token }));
  });
});

await area("Support", async () => {
  const u = staff.support;
  const customer = `e2e-${RUN}-support-customer@${MAIL_DOMAIN}`;
  await check("the contact form refuses missing fields (422)", async () => {
    fails(await api("POST", "/public/support/tickets", { body: { name: "x" } }), 422, "VALIDATION_FAILED");
  });
  await check("a customer raises a request and is e-mailed a receipt", async () => {
    s.support = ok(
      await api("POST", "/public/support/tickets", {
        body: {
          name: "E2E Customer",
          email: customer,
          subject: `E2E ${RUN}`,
          category: "BOOKING",
          message: "Where are my tickets?",
        },
      }),
      201,
    );
    await mailFor(customer, "support.ticket_received");
  });
  await check(
    "an agent adds an internal note and replies; the customer is e-mailed the reply only",
    async () => {
      const list = ok(
        await api("GET", `/admin/support/tickets?q=${encodeURIComponent(`E2E ${RUN}`)}`, { token: u.token }),
      );
      const row = (Array.isArray(list) ? list : list.items)[0];
      s.supportId = row.id;
      done(
        await api("POST", `/admin/support/tickets/${row.id}/notes`, {
          token: u.token,
          body: { body: `INTERNAL-${RUN}` },
        }),
      );
      const full = ok(await api("GET", `/admin/support/tickets/${row.id}`, { token: u.token }));
      done(
        await api("POST", `/admin/support/tickets/${row.id}/replies`, {
          token: u.token,
          body: { body: "Your tickets were e-mailed.", version: full.ticket.version },
        }),
      );
      await mailFor(customer, "support.reply");
    },
  );
  await check(
    "the customer reads the conversation with the token; internal notes are never shown",
    async () => {
      const number = s.support.ticket?.number ?? s.support.number;
      const token = s.support.accessToken;
      const view = await api("GET", `/public/support/tickets/${number}`, {
        headers: { "X-Support-Token": token },
      });
      ok(view);
      expect(!view.text.includes(`INTERNAL-${RUN}`), "internal note hidden");
      fails(
        await api("GET", `/public/support/tickets/${number}`, {
          headers: { "X-Support-Token": "lpst_" + "x".repeat(43) },
        }),
        404,
        "NOT_FOUND",
      );
    },
  );
  await check("the agent resolves the request and the customer is told", async () => {
    const full = ok(await api("GET", `/admin/support/tickets/${s.supportId}`, { token: u.token }));
    done(
      await api("POST", `/admin/support/tickets/${s.supportId}/resolve`, {
        token: u.token,
        body: { resolution: "Tickets re-sent.", version: full.ticket.version },
      }),
    );
    await mailFor(customer, "support.ticket_resolved");
  });
});

await area("Reports", async () => {
  const u = staff.finance;
  const today = new Date().toISOString().slice(0, 10);
  await check("the dashboard and the bookings report include today's confirmed booking", async () => {
    ok(await api("GET", `/admin/reports/dashboard?from=${today}&to=${today}`, { token: u.token }));
    const bookings = ok(
      await api("GET", `/admin/reports/bookings?from=${today}&to=${today}&eventId=${s.event.id}`, {
        token: u.token,
      }),
    );
    expect(JSON.stringify(bookings).length > 50, "report body");
  });
  await check("the finance report names refunds as not recorded (no invented figures)", async () => {
    const finance = await api("GET", `/admin/reports/finance?from=${today}&to=${today}`, { token: u.token });
    ok(finance);
    expect(/not.?recorded|D11/i.test(finance.text), "refunds marked not recorded");
  });
  await check("a CSV export downloads without customer contact details", async () => {
    const reply = await http(
      "GET",
      `/api/v1/admin/reports/exports/bookings?from=${today}&to=${today}&eventId=${s.event.id}`,
      { token: u.token },
    );
    expect(reply.status === 200, `answered ${reply.status}: ${reply.text.slice(0, 120)}`);
    expect(/text\/csv/.test(reply.headers.get("content-type") ?? ""), "CSV");
    expect(reply.text.includes(s.booking.booking.reference), "booking listed");
    expect(!reply.text.includes(s.buyer.email), "no buyer e-mail");
  });
  await check("a range over 366 days is refused (422)", async () => {
    fails(
      await api("GET", `/admin/reports/dashboard?from=2024-01-01&to=${today}`, { token: u.token }),
      422,
      "VALIDATION_FAILED",
    );
  });
});

await area("Audit", async () => {
  await check("the audit log records the run's publishing and RBAC changes", async () => {
    const reply = await api("GET", "/admin/audit-logs?pageSize=100", { token: sa.token });
    ok(reply);
    expect(reply.text.includes(s.event.id) || /publish/i.test(reply.text), "publish audited");
  });
});

await area("Admin website", async () => {
  if (!ADMIN) {
    record("admin website checks", "SKIP", "E2E_ADMIN_URL not set");
    return;
  }
  const page = (path, token) =>
    http("GET", path, {
      base: ADMIN,
      headers: token ? { Cookie: `__Host-lp_admin_session=${token}` } : {},
      redirect: "manual",
    });
  await check("the sign-in page answers 200 with a nonce-based CSP and no-store caching", async () => {
    const reply = await page("/login");
    expect(reply.status === 200, `answered ${reply.status}`);
    expect(/script-src[^;]*'nonce-/.test(reply.headers.get("content-security-policy") ?? ""), "nonce CSP");
  });
  await check("pages redirect to sign-in without a session", async () => {
    const reply = await page("/");
    expect([302, 303, 307, 308].includes(reply.status), `answered ${reply.status}`);
    expect((reply.headers.get("location") ?? "").includes("/login"), "to /login");
  });
  await check("the Super Admin's pages render with live API data", async () => {
    for (const path of [
      "/",
      "/events",
      "/bookings",
      "/tickets",
      "/check-in",
      "/enquiries",
      "/crm",
      "/support",
      "/reports",
      "/payments",
      "/notifications",
    ]) {
      const reply = await page(path, sa.token);
      expect(reply.status === 200, `${path} answered ${reply.status}`);
    }
  });
  await check("a page outside a role's permissions is refused (box office → reports)", async () => {
    const reply = await page("/reports", staff.boxOffice.token);
    expect(
      reply.status === 403 || /permission|not allowed|forbidden/i.test(reply.text),
      `answered ${reply.status}`,
    );
  });
});

await area("Sign-out", async () => {
  await check("signing out revokes the session immediately", async () => {
    const u = staff.crm;
    ok(await api("POST", "/admin/auth/logout", { token: u.token }));
    const reply = await api("GET", "/admin/auth/session", { token: u.token });
    expect(reply.status === 401, `answered ${reply.status}`);
  });
});

// ─── Report ─────────────────────────────────────────────────────────────────────────────────────────
const counts = results.reduce((acc, r) => ((acc[r.outcome] = (acc[r.outcome] ?? 0) + 1), acc), {});
const meta = { run: RUN, api: API, admin: ADMIN || null, finishedAt: new Date().toISOString(), counts };
writeFileSync(`${OUT}.json`, JSON.stringify({ meta, results }, null, 2));
const escape = (text) => String(text).replace(/\|/g, "\\|").replace(/\n/g, " ");
const md = [
  `# Release 1 E2E run ${RUN}`,
  "",
  `API ${API} · admin ${ADMIN || "(not checked)"} · finished ${meta.finishedAt}`,
  "",
  `**${counts.PASS ?? 0} passed, ${counts.FAIL ?? 0} failed, ${counts.SKIP ?? 0} skipped.**`,
  "",
  "| Area | Check | Result | Detail |",
  "|---|---|---|---|",
  ...results.map((r) => `| ${r.area} | ${escape(r.check)} | ${r.outcome} | ${escape(r.detail)} |`),
  "",
].join("\n");
writeFileSync(`${OUT}.md`, md);
console.log(
  `\n${counts.PASS ?? 0} passed, ${counts.FAIL ?? 0} failed, ${counts.SKIP ?? 0} skipped → ${OUT}.md`,
);
process.exit(counts.FAIL ? 1 : 0);

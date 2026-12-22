// Phase 11 (D29): measures API latency at fixed concurrency levels. Node 20+ only, no dependencies.
// Run it against a LOCAL API that uses a disposable, seeded database (scripts/perf/seed-volume.sql),
// started with TRUST_PROXY=loopback so each request can carry its own X-Forwarded-For and the per-IP
// throttles measure the endpoint rather than the limiter. Never point it at a shared or production API.
//
//   PERF_STATE=<file> node scripts/perf/load.mjs [--levels 1,10,50] [--requests 40] [--only name,...]
//
// PERF_STATE is a JSON file { "baseUrl", "email", "password", "secret" } for a local Super Admin; the
// authenticator secret is written there on first enrolment. Results print as a Markdown table and are
// written next to PERF_STATE as perf-results.json.

import { createHmac, randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { performance } from "node:perf_hooks";

const statePath = process.env.PERF_STATE;
if (!statePath) throw new Error("Set PERF_STATE to the JSON state file.");
const state = JSON.parse(readFileSync(statePath, "utf8"));
const base = `${state.baseUrl.replace(/\/+$/, "")}/api/v1`;
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(state.baseUrl.replace(/\/+$/, ""))) {
  throw new Error("load.mjs only runs against a local API (http://127.0.0.1 or http://localhost).");
}

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : fallback;
};
const levels = option("levels", "1,10,50").split(",").map(Number);
const requestsPerLevel = Number(option("requests", "40"));
const only = option("only", "")?.split(",").filter(Boolean) ?? [];

let ip = 0;
const nextIp = () => {
  ip += 1;
  return `10.${(ip >> 16) & 255}.${(ip >> 8) & 255}.${ip & 255}`;
};

async function call(method, path, { token, body, headers = {} } = {}) {
  const all = { "X-Forwarded-For": nextIp(), ...headers };
  if (token) all.Authorization = `Bearer ${token}`;
  if (body !== undefined) all["Content-Type"] = "application/json";
  const started = performance.now();
  const response = await fetch(`${base}${path}`, {
    method,
    headers: all,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  const ms = performance.now() - started;
  return { status: response.status, ms, bytes: text.length, json: () => JSON.parse(text) };
}

// RFC 6238 TOTP (SHA-1, 6 digits, 30 s), as authenticator apps compute it.
function base32(secret) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const char of secret.replace(/=+$/, "").toUpperCase())
    bits += alphabet.indexOf(char).toString(2).padStart(5, "0");
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
}
function totp(secret, step) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const hmac = createHmac("sha1", base32(secret)).update(counter).digest();
  const offset = hmac[hmac.length - 1] & 15;
  return String((hmac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}
let lastStep = 0;
async function freshCode() {
  // Codes are single use per 30-second step: wait for an unused step rather than reuse one.
  for (;;) {
    const step = Math.floor(Date.now() / 30_000);
    if (step > lastStep) {
      lastStep = step;
      return totp(state.secret, step);
    }
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
}

async function signIn() {
  const login = await call("POST", "/admin/auth/login", {
    body: { email: state.email, password: state.password },
  });
  if (login.status !== 200) throw new Error(`sign-in failed: ${login.status}`);
  const data = login.json().data;
  let session;
  if (data.status === "MFA_ENROLMENT_REQUIRED") {
    const start = await call("POST", "/admin/auth/mfa/enrol/start", {
      body: { challengeToken: data.challengeToken },
    });
    state.secret = start.json().data.secret;
    writeFileSync(statePath, JSON.stringify(state, null, 2));
    const confirm = await call("POST", "/admin/auth/mfa/enrol/confirm", {
      body: { challengeToken: data.challengeToken, code: await freshCode() },
    });
    session = confirm.json().data;
  } else if (data.status === "MFA_REQUIRED") {
    const verify = await call("POST", "/admin/auth/mfa/verify", {
      body: { challengeToken: data.challengeToken, code: await freshCode() },
    });
    session = verify.json().data;
  } else {
    session = data;
  }
  if (!session?.accessToken) throw new Error("sign-in did not return a session");
  return session;
}

let session = await signIn();
async function refresh() {
  const reply = await call("POST", "/admin/auth/refresh", { body: { refreshToken: session.refreshToken } });
  if (reply.status !== 200) throw new Error(`refresh failed: ${reply.status}`);
  session = reply.json().data;
}

const today = new Date().toISOString().slice(0, 10);
const yearAgo = new Date(Date.now() - 364 * 86_400_000).toISOString().slice(0, 10);
const range = `from=${yearAgo}&to=${today}`;
// About 41,000 seeded bookings: under the 50,000-row cap of one export file.
const range150 = `from=${new Date(Date.now() - 149 * 86_400_000).toISOString().slice(0, 10)}&to=${today}`;

/** Read scenarios: [name, path]. Writes are measured separately below. */
const reads = [
  ["health (readiness)", "/health/ready"],
  ["dashboard", "/admin/reports/dashboard"],
  ["report: bookings, 1 year", `/admin/reports/bookings?${range}`],
  ["report: finance, 1 year", `/admin/reports/finance?${range}`],
  ["report: events, 1 year", `/admin/reports/events?${range}`],
  ["report: crm, 1 year", `/admin/reports/crm?${range}`],
  ["report: operations, 1 year", `/admin/reports/operations?${range}`],
  ["bookings list, page 1", "/admin/bookings?pageSize=25"],
  ["bookings search (contains)", "/admin/bookings?q=buyer4242&pageSize=25"],
  ["tickets list, page 1", "/admin/tickets?pageSize=25"],
  ["payments list, page 1", "/admin/payments?pageSize=25"],
  ["leads list, page 1", "/admin/leads?pageSize=25"],
  ["leads search (contains)", "/admin/leads?q=lead%204242&pageSize=25"],
  ["audit log, page 1", "/admin/audit-logs?pageSize=25"],
  ["audit log, filtered by action", "/admin/audit-logs?action=report.exported&pageSize=25"],
  ["export: bookings CSV, 150 days (~41,000 rows streamed)", `/admin/reports/exports/bookings?${range150}`],
  ["export: bookings CSV, 1 year (refused: over 50,000 rows)", `/admin/reports/exports/bookings?${range}`],
];

function percentile(sorted, p) {
  if (sorted.length === 0) return NaN;
  const index = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, index)];
}

async function measure(name, makeRequest, concurrency, total) {
  const latencies = [];
  const statuses = {};
  let bytes = 0;
  let issued = 0;
  const started = performance.now();
  async function worker() {
    while (issued < total) {
      issued += 1;
      const reply = await makeRequest();
      latencies.push(reply.ms);
      bytes += reply.bytes;
      statuses[reply.status] = (statuses[reply.status] ?? 0) + 1;
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker));
  const wall = performance.now() - started;
  latencies.sort((a, b) => a - b);
  return {
    name,
    concurrency,
    requests: latencies.length,
    p50: percentile(latencies, 50),
    p95: percentile(latencies, 95),
    p99: percentile(latencies, 99),
    max: latencies[latencies.length - 1],
    rps: latencies.length / (wall / 1000),
    avgBytes: Math.round(bytes / latencies.length),
    statuses,
  };
}

const results = [];
const fmt = (ms) => (ms >= 100 ? ms.toFixed(0) : ms.toFixed(1));
function print(result) {
  const statuses = Object.entries(result.statuses)
    .map(([status, count]) => `${status}×${count}`)
    .join(" ");
  console.log(
    `| ${result.name} | ${result.concurrency} | ${result.requests} | ${fmt(result.p50)} | ${fmt(result.p95)} | ` +
      `${fmt(result.p99)} | ${fmt(result.max)} | ${result.rps.toFixed(1)} | ${statuses} |`,
  );
}

console.log("| Scenario | Concurrency | Requests | p50 ms | p95 ms | p99 ms | max ms | req/s | Statuses |");
console.log("|---|---:|---:|---:|---:|---:|---:|---:|---|");

for (const [name, path] of reads) {
  if (only.length > 0 && !only.some((part) => name.includes(part))) continue;
  for (const concurrency of levels) {
    await refresh();
    // Exports stream large files: fewer requests, so a run stays within minutes.
    const total = path.includes("/exports/")
      ? Math.max(concurrency, 5)
      : Math.max(requestsPerLevel, concurrency * 4);
    const result = await measure(
      name,
      () => call("GET", path, { token: session.accessToken }),
      concurrency,
      total,
    );
    results.push(result);
    print(result);
  }
}

// Write path: guest bookings for one ticket type, each with a fresh buyer and Idempotency-Key.
const bookableName = "public booking (hold seats)";
if (only.length === 0 || only.some((part) => bookableName.includes(part))) {
  const events = await call("GET", "/admin/bookings/bookable-events", { token: session.accessToken });
  const event =
    events.status === 200 ? events.json().data.find((entry) => entry.ticketTypes?.length) : undefined;
  if (!event) {
    console.log(`| ${bookableName} | – | – | skipped: no bookable event | | | | | |`);
  } else {
    let buyer = 0;
    const ticketTypeId = event.ticketTypes[0].id;
    for (const concurrency of levels) {
      const result = await measure(
        bookableName,
        () => {
          buyer += 1;
          const n = `${Date.now() % 1e6}${buyer}`.slice(-8).padStart(8, "0");
          return call("POST", "/public/bookings", {
            headers: { "Idempotency-Key": randomUUID() },
            body: {
              eventId: event.id,
              buyer: { name: `Load Buyer ${n}`, email: `load.${n}@perf.example`, phone: `+9170${n}` },
              items: [{ ticketTypeId, quantity: 1 }],
            },
          });
        },
        concurrency,
        Math.max(requestsPerLevel, concurrency * 4),
      );
      results.push(result);
      print(result);
    }
  }
}

writeFileSync(
  join(dirname(statePath), "perf-results.json"),
  JSON.stringify({ measuredAt: new Date().toISOString(), node: process.version, levels, results }, null, 2),
);

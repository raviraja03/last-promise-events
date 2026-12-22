# Release 1 Hardening Report: Security, QA and Performance (Phase 11)

**Scope:** the Release 1 Admin Panel (`apps/admin-web`) and Backend API (`apps/api`), with the shared
database schema (`prisma/`). The customer website and the mobile app were not changed; findings that
touch them are reported for their owner (§9).
**Date:** 2026-12-22. **Decision:** D29. **Branch:** `release-1/phase-11-hardening`.
**Nothing here was run against production.** Every database test used a disposable local server.

This document holds the five Phase 11 deliverables: the security report (§2–§4), the QA report (§5), the
performance report (§6), the remediation list (§8) and the readiness assessment (§10). The backup drill
and the production backup procedure are in `BACKUP_AND_RESTORE_RUNBOOK.md`.

---

## 0. Summary

**Verdict: the Admin Panel and the API are ready for staging, not yet for production launch.**

The code-level acceptance criteria are met:

- no critical issue is open;
- every high issue found in our scope is fixed, or accepted with a reason;
- every test passes, on PGlite and now also on real PostgreSQL 17;
- RBAC is verified;
- the restore drill passed.

Launch still depends on production work that only the host and the founder can do: production backups,
external monitoring and alerting, a real payment gateway, and a decision on the database time zone that
also affects the customer website (§9, RISK-T32). §10 lists these.

**Testing against real PostgreSQL found four real defects that the earlier single-connection tests could
not see. All four are fixed:**

| # | Defect | Effect before the fix |
|---|---|---|
| 1 | The pg driver adapter writes timestamps in the **database session's time zone**. | On a server not set to UTC, every timestamp is stored shifted by the offset. Prisma hides it, because reads shift it back, but SQL does not: reports put IST days wrong. |
| 2 | Every request could wait **only 2 s for a database connection**: the pool used the health probe's timeout. | Under a burst, buyers got a 500 instead of waiting. One of 8 buyers racing for the last seats was wrongly refused. |
| 3 | Reports had no limit on database use: **one dashboard runs up to 19 queries at once**. | A few staff opening reports took the whole pool. Bookings, check-in and the notification worker then failed: 164 errors (500) in the first load run. |
| 4 | Payment confirmation used **Prisma's 2 s / 5 s transaction defaults**. | Under load, 9 of 530 payment confirmations failed. They rolled back cleanly, but needed a webhook retry or reconciliation. |

---

## 1. How it was tested (conditions)

| | |
|---|---|
| Machine | Windows 11 Pro, 12 logical CPUs, 16 GB RAM, of which **0.8–1.2 GB was free**. Other projects' processes were running at the same time (another app's end-to-end run, a database script). |
| Node.js | v26.15.0 |
| Database | PostgreSQL **17.7**, the official portable binaries, local (127.0.0.1:55432), `shared_buffers` 256 MB, `max_connections` 100, server time zone Asia/Calcutta (the OS default), scram authentication |
| API | Built `dist/main.js`, `NODE_ENV=development`, `DATABASE_POOL_MAX=10`, fake payment gateway (test mode), e-mail to the dev outbox, `TRUST_PROXY=loopback` with a different `X-Forwarded-For` per request so the per-IP limiter did not distort latency |
| Admin web | `next build` output served by `next start` (production mode), with a real API session |
| Data volume | `apps/api/scripts/perf/seed-volume.sql`: 200 events, 600 ticket types, 100,000 orders, 200,000 tickets, 120,000 check-ins, 92,000 payments, 30,000 CRM customers, 50,000 leads and 500,000 audit rows over 365 days (630 MB) |
| Load tool | `apps/api/scripts/perf/load.mjs` (no dependencies): fixed concurrency 1, 10 and 50; at least 40 requests per level (200 at 50); p50, p95, p99 and max of the client-side latency |

**Read the latency figures as relative, not absolute.** Opening one PostgreSQL connection on this machine
took 350 ms at the median and up to 1.7 s, against single-digit milliseconds on a Linux server. Some
runs were disturbed by the other workloads. The before/after comparisons were run back to back under the
same conditions.

---

## 2. Security report

### 2.1 Findings

| ID | Area | Finding | Severity | Status |
|---|---|---|---|---|
| SEC-01 | Sensitive data | **The development e-mail outbox was public.** `GET /api/v1/dev/outbox` (`@Public`) lists staff invitation and password-reset links, booking links and support links. It exists only when `NODE_ENV` is not production and `EMAIL_TRANSPORT=dev-outbox`, so production never had it. But a development or staging server reachable from a network would hand out sign-in links to anyone. | High (on any reachable non-production server) | **Fixed.** It now answers only a direct request from the same machine: the TCP peer must be loopback (read from the socket, never from a header) and the request must carry no `X-Forwarded-For`, `Forwarded` or `X-Real-IP`, because a reverse proxy on the same host also connects from loopback. Anything else gets the 404 of a missing route. Test added. |
| SEC-02 | Rate limiting | **If production runs with `TRUST_PROXY=false`, every staff member shares one throttle bucket.** The admin panel calls the API server-to-server and forwards the client IP in `X-Forwarded-For`; with `TRUST_PROXY=false` the API ignores that header, so all sign-ins count against the admin server's single IP (10 per 15 minutes). One person mistyping a password could lock everyone out, and the audit log would record the proxy's address. | Medium | **Mitigated.** The API logs a start-up warning in production when `TRUST_PROXY` is false (test added). Deployment must set `loopback` or the hop count (§10). |
| SEC-03 | Rate limiting | The throttler stores its counters in process memory: they reset on restart and are not shared between API instances. | Low (one instance in Release 1) | Accepted. Move to Redis storage before running more than one API instance (RISK-T29). |
| SEC-04 | Uploads | Media and CRM attachments are checked by their content, not their name, are stored under server-generated keys and are downloaded as attachments, but are not scanned for malware. | Medium | Accepted for Release 1: staff-only uploads, PDF and images only. Add scanning before customers can upload. |
| SEC-05 | Audit integrity | `admin_audit_logs` is append-only through a trigger that blocks UPDATE and DELETE. The table owner can still TRUNCATE it or drop the trigger. | Low | Accepted. Recommended production roles are in the runbook (§4): the application role owns nothing, and migrations run as a separate owner. The trigger survived the restore drill. |
| SEC-06 | Time zone / data integrity | Defect 1 in §0: timestamps shifted by the session time zone. | High (data integrity; only on a non-UTC server) | **Fixed in the API.** Every API connection now runs `-c TimeZone=UTC`; regression test added. **The customer website has the same exposure** (§9). |
| SEC-07 | Availability | Defects 2–4 in §0: a burst or a few reports could exhaust the pool and fail bookings, check-in and payment confirmation. | High | **Fixed** (§6.3). |

### 2.2 Reviewed and found sound (no change needed)

| Area | What was checked | Result |
|---|---|---|
| Authentication | Argon2id passwords. A dummy hash for unknown accounts, so response time does not reveal which e-mails exist. Lockout after 5 failures with the same answer as an unknown account. Throttles: sign-in 10/15 min, e-mail actions 5/15 min, refresh 30/min. | Sound |
| MFA | TOTP is mandatory for any role with grants. Each code works once (a conditional update on the last used step). Recovery codes are single-use. Only another Super Admin can reset MFA. | Sound |
| Sessions | Opaque access tokens. Grants are reloaded from the database on every request, so a revoked role takes effect at once. Idle and absolute expiry. Revocation on suspension, role removal and password change. | Sound |
| Refresh rotation | Row lock (`FOR UPDATE`), single use. Reuse after the 10-second grace window revokes the session. **New: 6 parallel refreshes with one token on real PostgreSQL produce one successor pair and one live token** (test added). | Sound |
| RBAC | The architecture test requires every route to declare `@Public`, `@SelfService` or a permission (deny by default). Permissions and scopes are enforced in the API, independently of the admin panel. Privilege-escalation tests cover: Super Admin only, no acting on yourself, the delegation ceiling, explicit DENY beating a grant, and protection of the last Super Admin. | Sound; all tests pass on real PostgreSQL |
| Input validation | zod on every body, query and parameter (errors are 422). JSON-only bodies, except the two raw-body routes. Body size limit. | Sound |
| SQL injection | No `$queryRawUnsafe` or `$executeRawUnsafe`. `Prisma.raw` is used only with constants and identifiers that `col()` has validated. | Sound |
| XSS / CSRF | Admin web: a nonce-based CSP with `strict-dynamic`, no inline styles, no `dangerouslySetInnerHTML`. Cookies are `__Host-`, HttpOnly, Secure and SameSite=Strict. Route handlers are GET-only. Server Actions check the origin. Measured headers on `next start`: CSP, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: no-referrer`, HSTS and a Permissions-Policy. | Sound |
| CORS | An allow-list; https origins only in production; empty by default (the apps call the API server-to-server). | Sound |
| Secrets | Production refuses to start without its secrets, and refuses the dev outbox, local storage and the fake gateway. Logs carry only id, method, URL, remote address and status. Booking and support tokens travel in headers, not URLs. OTPs, tokens and passwords are never logged. | Sound |
| Public routes | Sign-in flow, public catalogue and CMS reads, booking links (token in a header), the contact form (rate-limited), the payment webhook (signature-checked), health, and the fake gateway (404 in production or with any other provider). | Sound |
| Check-in tokens | QR tokens are HMACs over the ticket and its version; the scan looks up the SHA-256 of the exact string. Ten gates scanning one ticket at the same moment admit it exactly once on real PostgreSQL. | Sound |

## 3. Payment security

| Check | Result |
|---|---|
| Webhook signature | Constant-time HMAC over the raw body. A forged or unsigned body gets 400. Tested. |
| Idempotency | The provider event ID is unique in the database. **Duplicate webhooks delivered in parallel on real PostgreSQL apply once.** |
| Duplicate payments | One payment per order (unique `order_id`). A retry reuses the same gateway order. A capture after cancellation or expiry opens a reconciliation issue and never sells a seat twice. |
| Refund authorisation | No refund route exists in Release 1. Refunds are done by hand in the gateway dashboard and recorded as a reconciliation resolution (D25). |
| Inventory consistency | **250 buyers racing for 49 seats on real PostgreSQL (5 rounds of 50): exactly 49 bookings, every other buyer got `409 SOLD_OUT`, no 500s.** `held_count` matched the active hold rows and the pending orders in every round. |
| Frontend trust | The payment status comes only from the verified webhook or reconciliation, never from the browser. |
| Card data | None is stored. The gateway holds it. |
| Under load | With the new transaction limits, 530 of 530 payments confirmed while a 50-way dashboard flood ran. Before the fix, 9 of 530 failed (§0, defect 4). |

## 4. Database review

| Area | Result |
|---|---|
| Migrations on real PostgreSQL | All 10 migrations (9 existing plus Phase 11's two-index migration) apply cleanly on PostgreSQL 17.7. |
| Schema drift | `prisma migrate diff` (database → schema) reports only the 14 hand-written cross-module foreign keys, which ADR-004 deliberately keeps out of the Prisma schema. Hand-written CHECKs, partial unique indexes, triggers and views do not show up. **Risk:** running `prisma migrate dev` against a real database would generate statements dropping those 14 foreign keys. Migrations stay hand-reviewed SQL, and nobody runs `migrate dev` against a shared database (RISK-T28). |
| Foreign keys and constraints | 457 constraints in total. The seed exercised every CHECK on orders, tickets, payments, leads and audit rows. |
| Unique constraints | Booking reference, idempotency hash, one open order per buyer and event (partial unique), ticket number and token hash, payment per order, provider order ID, webhook event ID: all hold under the parallel tests. |
| Indexes | Two missing indexes found by measurement and added: `payments_created_idx` and `tickets_issued_idx` (§6.2). The report queries use the Phase 10 indexes (EXPLAIN, §6.2). |
| Transaction boundaries | Booking, payment confirmation, ticket issue and notification enqueueing share one transaction (D25–D27). Limits now: wait up to 10 s for a connection, finish within 15 s. |
| Concurrent writes | Seat holds, check-in, duplicate webhooks, idempotency-key replays and refresh rotation all hold under true parallel transactions on real PostgreSQL. |
| Migration safety | The new index migration is additive. On a large production table, build the indexes with `CREATE INDEX CONCURRENTLY` in a quiet period, as the migration notes. |
| Backup and restore | Drill passed: dump 34 s, restore 58 s, row counts, content checksums and schema objects identical (runbook §5). **No production backup exists yet** (RISK-T04). |

---

## 5. QA report

| Suite | Runner | Result |
|---|---|---|
| `npm run verify` (lint, typecheck, test and build of all workspaces) | Turborepo | **16/16 tasks** |
| API unit, integration and API end-to-end (PGlite) | node:test | **190/190** (182 before Phase 11, plus 8 new) |
| API suites on **real PostgreSQL 17.7** (`TEST_POSTGRES_URL`, a pool of 10, one suite at a time) | node:test | **190/190** on the final code: the 178 tests outside the check-in suite passed in the full run, which the laptop interrupted with 3 h 25 min of Windows standby in the middle of the check-in suite (6 tests then hit dead connections and got 503), plus the check-in suite re-run alone, 12/12. The first-ever run: 155 pass, 10 fail, 20 cancelled; see below. |
| Admin web (auth, session, permissions, navigation, CSP, components) | node:test | **39/39** |
| Customer website (root; unchanged, run to check the lockfile patch) | node:test + `next build` | **12/12**, build OK |

What the suites cover: authentication and MFA, RBAC and scopes, sessions and refresh rotation, the
catalogue and CMS, CRM and operations, bookings, holds and payments (webhooks, duplicates, failures,
expiry, reconciliation), tickets and check-in (duplicate, concurrent and cancelled scans, undo, reissue),
notifications and support, reports and exports, configuration, the HTTP envelope, and the architecture
rules.

The admin UI is covered by the admin-web unit tests and by loading 14 pages with a real session (§6.4).
Every page returned 200 with data from the seeded database. There is no browser end-to-end suite yet
(RISK-T30).

**New in Phase 11:**

- `TEST_POSTGRES_URL` runs every API suite on a real PostgreSQL server, each suite in a new database that
  is dropped afterwards (`test/support/database.ts`).
- Tests added for:
  - the dev outbox restriction;
  - the parallel refresh race;
  - the UTC session;
  - per-page payment attempt counts;
  - the report bulkhead;
  - the 503 mapping for an exhausted pool;
  - the production start-up warning;
  - the new configuration defaults.

**What the first real-PostgreSQL runs found**, and why each is closed:

| Symptom | Cause | Fix |
|---|---|---|
| A report counted an order on the wrong IST day | The timestamp was stored shifted (defect 1) | UTC sessions |
| "8 parallel buyers, 4 seats: only 3 bookings" | A request waited more than 2 s for a connection and got a 500 (defect 2) | `DATABASE_POOL_TIMEOUT_MS` (10 s), separate from the 2 s readiness probe |
| Notifications and check-in suites cancelled | Connection set-up on this memory-starved machine exceeded the timeouts when seven suites ran at once | Run one suite at a time on this machine; the code fix is the same as above |
| A "tampered" QR code was admitted | **A test defect, not a security one.** The test replaced the last character with `A`; the genuine code already ended in `A` (about 1 run in 64), so the "tampered" code was the real one. | The test now changes a middle character and asserts the code differs |

---

## 6. Performance report

All figures were measured as described in §1. Latency is in milliseconds, as the client saw it.

### 6.1 API after the fixes (seeded volume)

| Scenario | c=1 p50 | c=1 p95 | c=10 p50 | c=10 p95 | c=50 p50 | c=50 p95 | c=50 outcome |
|---|---:|---:|---:|---:|---:|---:|---|
| Health (readiness) | 4 | 7 | 26 | 650 | 293 | 374 | 200 × 200 |
| Dashboard (30 days) | 203 | 622 | 1,859 | 2,349 | 7,263 | 8,251 | 200 OK |
| Report: bookings, 1 year | 929 | 1,166 | 5,145 | 5,769 | 17,994 | 20,667 | 191 OK, 9 shed (503) |
| Report: finance, 1 year | 717 | 1,205 | 6,739 | 7,916 | 20,029 | 21,042 | 60 OK, 140 shed (503) |
| Report: events, 1 year | 622 | 1,877 | 3,688 | 6,691 | 17,898 | 20,142 | 200 OK |
| Report: CRM, 1 year | 58 | 322 | 332 | 1,453 | 1,677 | 1,987 | 200 OK |
| Report: operations, 1 year | 1,012 | 1,647 | 8,756 | 10,339 | 20,439 | 21,891 | 93 OK, 107 shed (503) |
| Bookings list, page 1 | 43 | 54 | 80 | 1,299 | 718 | 831 | 200 OK |
| Bookings search ("contains") | 511 | 1,553 | 1,656 | 2,839 | 6,896 | 10,169 | 200 OK |
| Tickets list, page 1 | **66** | 90 | 142 | 221 | 642 | 755 | 200 OK |
| Payments list, page 1 | **29** | 36 | 82 | 121 | 485 | 667 | 200 OK |
| Leads list, page 1 | 39 | 48 | 114 | 178 | 625 | 685 | 200 OK |
| Leads search ("contains") | 231 | 324 | 517 | 843 | 2,815 | 3,290 | 200 OK |
| Audit log, page 1 (500k rows) | 106 | 126 | 220 | 247 | 1,122 | 1,522 | 200 OK |
| Audit log, filtered by action | 105 | 136 | 171 | 267 | 1,110 | 1,317 | 200 OK |
| Export: bookings CSV, 150 days, ~41,000 rows streamed | 1,137 | 1,454 | 5,684 | 5,716 | 31,140 | 31,504 | 50 files OK |
| Export: 1 year (over 50,000 rows: refused by design) | 386 | 965 | 2,383 | 4,373 | 9,136 | 17,397 | 422 as designed |
| Public booking (hold seats) | 45 | 68 | 244 | 1,368 | 1,114 | 1,704 | 201 × 200 |

Notes:

- **Concurrency 50 on reports is far above Release 1's expected use** (a handful of staff). Past the
  limit, the bulkhead now sheds report requests with **503 + Retry-After** instead of letting them starve
  the rest of the API. That is the intended trade-off.
- **"Contains" searches scan the table**: 0.2–0.5 s at 50,000–100,000 rows. Acceptable for Release 1;
  trigram indexes (`pg_trgm`) are the fix when the tables grow (RISK-RP04).
- **Year-long reports are live aggregates of about 1 s each.** RISK-RP01 now has a measurement:
  acceptable for a small staff, with summary tables as the scale path.

### 6.2 Before and after the fixes

| Measure | Before | After | Change |
|---|---|---|---|
| Server errors in the full load run | **164 × 500** (pool exhausted), 8 × 503 from readiness | **0 × 500**. Overload of reports only: 503 + Retry-After. Readiness stays 200. | Fixed |
| Dashboard, p50 at c=1 / c=10 / c=50 | 732 / 3,638 / 13,538 (3 × 500) | 203 / 1,859 / 7,263 (no errors) | 2–3.6× faster: fewer statements fighting for the pool |
| Payments list, page 1, c=1 p50 | 298 (EXPLAIN on an idle database: 1,001 ms) | 29 | 10× faster |
| Tickets list, page 1, c=1 p50 | 396 | 66 | 6× faster |
| Public bookings at c=10 during a 50-way dashboard flood | (the flood exhausted the pool) | 200 of 200 created, p50 224, p95 847 | Protected |
| Payment confirmations at c=10 | 9 of 530 failed (transaction limits) | 530 of 530, during a dashboard flood | Fixed |

EXPLAIN (ANALYZE, BUFFERS), on an idle database, of the heaviest statements that `auto_explain` logged
during the load run:

| Statement | Time | Plan |
|---|---:|---|
| Payments list page (before) | 1,001 ms | Parallel sequential scan of payments, plus a GROUP BY over **every** payment attempt (Prisma's `_count` include), plus a top-N sort |
| Tickets list page (before) | 396 ms | Parallel sequential scan of 200,000 tickets, plus a top-N sort |
| Finance: payments started in the range | 447 ms | Sequential scans of orders and payments (now served by `payments_created_idx`) |
| Ticket totals for a year's events | 330 ms | Index-only scan of 200,000 tickets: inherent to the figure (RISK-RP01) |
| Export row count, 1 year | 358 ms | Sequential scan of 100,000 orders |
| Staff activity (30 days of audit rows) | 193 ms | Bitmap scan on `admin_audit_logs_occurred_idx` (41,000 rows) |
| Daily booking trend | 86 ms | Bitmap scan on `ticket_orders_created_idx` |

### 6.3 What was changed for performance and resilience

1. **`DATABASE_POOL_TIMEOUT_MS`** (new, default 10 s): how long a request may wait to open or borrow a
   pool connection. It was the 2 s readiness-probe timeout.
2. **Prisma transaction defaults** set client-wide: wait up to the pool timeout for a connection, and
   finish within 15 s (Prisma's defaults were 2 s and 5 s).
3. **Report bulkhead:** at most `REPORT_MAX_CONCURRENT_QUERIES` (default 3, always below the pool size)
   report statements run at once per process. The rest wait up to `REPORT_QUEUE_TIMEOUT_MS` (20 s), then
   get 503 + Retry-After. Export batches pass through it one batch at a time.
4. **An exhausted pool answers 503 + `Retry-After: 5`** instead of 500, so clients and the admin panel
   back off and retry.
5. **Payments list:** attempt counts come from the page's own payments, not from a GROUP BY over every
   attempt in the database.
6. **Two indexes** (migration `20261228090000_list_indexes`): `payments(created_at DESC, id DESC)` and
   `tickets(issued_at DESC, number)`.

### 6.4 Admin pages (`next build` + `next start`, real session, seeded data)

| Page | First load | Warm p50 | Warm max | HTML |
|---|---:|---:|---:|---:|
| `/login` (signed in: redirects) | 429 | 46 | 62 | 10 KB |
| `/` dashboard (30 days) | 2,013 | 1,032 | 1,778 | 184 KB |
| `/reports/events` | 305 | 250 | 421 | 146 KB |
| `/reports/bookings` (30 days) | 211 | 215 | 223 | 170 KB |
| `/reports/bookings`, 1 year | 2,733 | 1,410 | 1,648 | 1,032 KB |
| `/reports/finance` | 223 | 235 | 3,387 | 152 KB |
| `/reports/crm` | 926 | 199 | 595 | 59 KB |
| `/reports/operations` | 576 | 961 | 1,482 | 60 KB |
| `/bookings` | 178 | 86 | 102 | 82 KB |
| `/tickets` | 141 | 104 | 119 | 107 KB |
| `/payments` | 98 | 72 | 77 | 74 KB |
| `/crm/leads` (board) | 1,064 | 486 | 594 | 1,120 KB |
| `/access/audit` | 783 | 177 | 208 | 92 KB |
| `/notifications` | 225 | 80 | 265 | 105 KB |

The lead board (7 stages × at most 50 cards) and a 1-year report (366 days of charts and table) send
about 1 MB of HTML. Both are bounded. Trimming them is a later optimisation, not a defect.

### 6.5 Notification queue

| Run | Messages | Result | Throughput while sending | Time in queue |
|---|---:|---|---:|---|
| 530 bookings paid 10 at a time, API otherwise idle | 1,617 | all sent | 27.5 per second | p50 16 s, p95 25 s |
| The same during a 50-way dashboard flood (final code) | 1,590 | all sent | 15.6 per second | p50 35 s, p95 37 s |

Time in queue includes the payments themselves: paying all 530 took 34–68 s. The dev-outbox transport
costs nothing, so a real SMTP provider will be slower, and its own rate limit (default 60 per minute,
`NOTIFICATION_RATE_PER_MINUTE`) is the real ceiling. The test raised it to 10,000 per minute to measure
the engine itself.

---

## 7. Dependency audit (`npm audit`, 2026-12-22)

| Package | Severity | Where | Decision |
|---|---|---|---|
| `cross-spawn` 7.0.6 | **Critical** (3 Windows command and argument injection advisories: GHSA-ghv9-86vm-4v8m, GHSA-m6qr-m48x-3xhh, GHSA-w3gc-668g-rf8f) | Transitive and dev-only: `eslint`; and `prisma` → `@prisma/dev` → `foreground-child` | **Fixed:** lockfile-only update to **7.1.2** (inside the existing `^7.0.6` ranges) |
| `minimatch` 11.0.9 | Low (GHSA-3924-r96c-gp9w) | Dev-only: `typescript-eslint` → `@typescript-eslint/typescript-estree` | **Fixed:** lockfile-only update to **11.0.21** (inside `^11.0.1`). Its existing dependency `@isaacs/nonrecursive-glob-match` moves from 1.1.0 to 1.1.9. |
| `prisma`, `@prisma/config`, `effect` (ReDoS, GHSA-7589-6fvf-x4pw), `mysql2` (SQL injection under `NO_BACKSLASH_ESCAPES`, GHSA-f763-mv98-7rv9) | High (4) | The **Prisma CLI only**: `prisma` pins `@prisma/config` 7.10.1, which pins `effect` 3.20.0, and pins `mysql2` 3.24.4 | **Accepted, no version change** (founder decision). See below. |

**The lockfile patch.** Exactly three entries in `package-lock.json` changed; no `package.json` changed.
All three packages are dev-only.

```diff
 "node_modules/@isaacs/nonrecursive-glob-match":                 1.1.0  -> 1.1.9
 "node_modules/@typescript-eslint/typescript-estree/node_modules/minimatch": 11.0.9 -> 11.0.21
 "node_modules/cross-spawn":                                     7.0.6  -> 7.1.2
```

After the patch, `npm audit` reports **0 critical, 4 high (the Prisma CLI group), 0 low**. `verify` passes
16/16, including the customer website's tests and build.

**Why the Prisma highs are accepted:**

- **Unreachable at runtime.** The API runs `@prisma/client` and `@prisma/adapter-pg`. No file in
  `apps/api/src` or `apps/admin-web/src` imports `prisma`, `@prisma/config`, `effect` or `mysql2`.
- **Wrong database.** `mysql2` is only for MySQL datasources; ours is PostgreSQL.
- **Trusted input only.** `effect` runs inside the CLI while it reads our own `prisma.config.ts`, which an
  attacker cannot supply.
- **No fixed version exists.** We are on the newest 7.x (7.10.1). The `latest` tag (8.0.0-rc.45) still pins
  `effect` 3.20.0. The only audit "fix" is a downgrade to 6.19.3, a major version back, which would break
  the driver-adapter setup.

**Recheck trigger:** re-run `npm audit` whenever Prisma publishes a release, and upgrade when one pins
`effect` above 3.22.0 and `mysql2` above 3.24.6. Recorded as RISK-T31.

---

## 8. Remediation list

### Done in Phase 11

| # | Change | Files |
|---|---|---|
| R1 | API database sessions run in UTC | `apps/api/src/infrastructure/prisma/prisma.service.ts` |
| R2 | Separate pool-wait timeout (`DATABASE_POOL_TIMEOUT_MS`, 10 s) | `config/env.schema.ts`, `prisma.service.ts`, `.env.example` |
| R3 | Prisma transaction limits: wait = pool timeout, run ≤ 15 s | `prisma.service.ts` |
| R4 | Report bulkhead (`ReportGate`, `REPORT_MAX_CONCURRENT_QUERIES`, `REPORT_QUEUE_TIMEOUT_MS`) | `modules/reports/report-gate.ts`, `reports.service.ts`, `report-exports.service.ts`, `reports.module.ts`, config |
| R5 | An exhausted pool or transaction wait answers 503 + Retry-After | `common/http/api-exception.filter.ts` |
| R6 | Dev outbox: direct loopback requests only | `infrastructure/email/dev-outbox.controller.ts` |
| R7 | Production start-up warning when `TRUST_PROXY=false` | `config/startup-warnings.ts`, `main.ts` |
| R8 | Payments list counts attempts per page | `modules/payments/payments-admin.service.ts` |
| R9 | Two list indexes (additive migration) | `prisma/migrations/20261228090000_list_indexes/`, `prisma/schema.prisma` |
| R10 | Lockfile-only patch of `cross-spawn` and `minimatch` | `package-lock.json` |
| R11 | Test suites can run on real PostgreSQL (`TEST_POSTGRES_URL`) | `apps/api/test/support/database.ts`, every suite's pool size |
| R12 | Deterministic tamper test for QR codes | `apps/api/test/tickets-checkin.test.ts` |
| R13 | Reproducible volume seed and load tool | `apps/api/scripts/perf/seed-volume.sql`, `load.mjs` |
| R14 | Backup and restore runbook with the drill record | `docs/architecture/BACKUP_AND_RESTORE_RUNBOOK.md` |

### Open (needs the founder, the host or another team)

| # | Item | Owner |
|---|---|---|
| O1 | **Database time zone for the customer website** (§9) | Founder + website owner |
| O2 | Production backups: PITR or nightly dumps, off-site, alerting, a staging restore | Founder + host (runbook §6) |
| O3 | External monitoring and alerting: uptime checks on `/api/v1/health/ready`, error-rate alerts on the JSON logs, alerts on the notification queue | Founder + host |
| O4 | Set `TRUST_PROXY` correctly in production (`loopback` behind nginx on the same host) | Deployment |
| O5 | Run the API suites on real PostgreSQL in CI (`TEST_POSTGRES_URL` against a service container) | Engineering (needs CI, D5) |
| O6 | Database roles: an application role without DDL, a migration owner, a backup role | Host |
| O7 | Real payment gateway and its webhook secret; the fake gateway is refused in production | Founder (D6) |
| O8 | Browser end-to-end tests of the admin panel | Engineering, later phase |
| O9 | Trigram indexes for "contains" searches, and summary tables for year-long reports, when volume grows | Engineering, when measured need arises |
| O10 | Malware scanning before customer uploads are opened | Engineering, later phase |

---

## 9. For the customer website's owner (not changed by this track)

**The same time-zone defect affects the customer website.** `src/lib/prisma.ts` creates its client with
`new PrismaPg({ connectionString })` and no time-zone setting. If the production database's session time
zone is not UTC, every timestamp the website writes, such as enquiry times, is stored shifted by that
offset. Reads through Prisma shift it back, so the website looks right, while SQL, the admin reports and
the API (which now reads in UTC) see the shifted instants.

Three steps, all needing approval:

1. **Check (read-only):** run `SHOW timezone;` on the production database, as the website's role. If it
   says `UTC` or `Etc/UTC`, nothing stored so far is shifted.
2. **Protect both apps without a code change:** `ALTER ROLE <app role> SET timezone = 'UTC';` (or
   `ALTER DATABASE … SET timezone = 'UTC'`). This is a production database change (gate G0).
3. **Or in the website's code**, owned by its developer: pass `options: "-c TimeZone=UTC"` to `PrismaPg`,
   as the API now does.

If step 1 shows a non-UTC zone, existing website rows need a one-off, reviewed correction before the
admin reports can be trusted for them.

## 10. Release 1 readiness assessment

| Acceptance criterion | Status | Evidence |
|---|---|---|
| No unresolved critical security issues | **Met** | The one critical (`cross-spawn`, dev-only) is patched. No critical findings in the code review. |
| High-severity issues fixed or explicitly accepted | **Met** | SEC-01, SEC-06 and SEC-07 fixed. The Prisma CLI highs accepted with reasons and a recheck trigger (§7). |
| Tests pass | **Met** | verify 16/16; API 190/190 on PGlite **and** on real PostgreSQL 17.7; admin web 39/39; website 12/12 |
| Backups and restoration verified | **Partly met** | Procedure and restore verified on production-shaped data (runbook §5). **No production backup exists:** O2 must close before launch. |
| RBAC authorization verified | **Met** | Deny-by-default test on every route; scope, escalation, DENY and session tests pass on real PostgreSQL. |
| Monitoring is functional | **Partly met** | In-app: liveness and readiness (the readiness probe now stays up under load), structured JSON logs with request IDs and 5xx errors, the notification monitoring page (loaded, 200). **External** uptime checks and alerting are not set up (O3). |
| Remaining risks documented | **Met** | §8 (open items), §9, `RISK_REGISTER.md` (Phase 11 entries) |

**Ready for:** deploying the Admin Panel and the API to staging, running the production-backup and
monitoring set-up there (O2, O3), and the founder's decision on O1.

**Not ready for:** production launch, until O1–O4 and O7 are closed (Phase 12, gate G-Launch).

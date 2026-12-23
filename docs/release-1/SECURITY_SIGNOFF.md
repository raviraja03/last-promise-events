# Release 1: security sign-off

**Audience:** the founder, as the final security approver.
**Scope:** the Admin Panel (`apps/admin-web`), the API and worker (`apps/api`), and their deployment (`deploy/`). The customer website and mobile app are reviewed by their developer.
**Prepared:** Phase 12 (D30), 2026-12-22.

## 1. Verdict

**Engineering sign-off: GRANTED WITH CONDITIONS.**

- For **staging**: granted now.
- For **production**: granted only once conditions C1–C10 (§4) are closed.

This is a self-review by the engineering track, not an independent assessment. **Independent review: not done.** No external penetration test has been run; recommended before a public launch with real payments (C9).

| Role | Name | Decision | Date |
|---|---|---|---|
| Engineering (Admin/API track) | Eng lead | Granted with conditions C1–C9 (C10 added 2026-12-23 for D31) | 2026-12-22 |
| Founder | — | **Pending** | — |
| Independent reviewer | — | Not engaged | — |

## 2. Evidence

| Source | What it shows |
|---|---|
| `docs/architecture/RELEASE_1_HARDENING_REPORT.md` §2–§4 (Phase 11) | Findings SEC-01 to SEC-07, all fixed or accepted with reasons. Area-by-area review: authentication, MFA, sessions, refresh rotation, RBAC, input validation, SQL injection, XSS and CSRF, CORS, secrets, public routes, check-in tokens. Payment and database security. |
| `STAGING_DEPLOYMENT_REPORT.md` §5.2 (Phase 12) | In a production-mode rehearsal: no secret in any log or report; Swagger and the dev outbox are off; admin security headers are present; Redis needs a password; storage refuses wrong keys. |
| `UAT_REPORT.md` rows 4–14, 28, 33, 40, 44, 48 | Security failure paths proven end to end: no account enumeration, MFA, refresh replay, RBAC enforced by the API, booking and support tokens, forged webhook, check-in permission, internal notes hidden. |
| API test suite and the architecture test | Every route declares `@Public`, `@SelfService` or a permission (deny by default). The OpenAPI contract test fails if a staff route lacks a security declaration or a `/dev/` route is documented. |
| `npm audit` (2026-12-22) | 0 critical, 4 high, all in the Prisma CLI's tooling dependencies (`effect`, `mysql2`). Not in the API's runtime path. Accepted as RISK-T31 (Phase 11 report §7). |

## 3. Controls

| Control | Status |
|---|---|
| Staff authentication: Argon2id, lockout, no account enumeration | In place, tested |
| Staff MFA | **Removed by founder decision (D31, 2026-12-23).** Password only: RISK-S22, condition C10 |
| Opaque access tokens; rotating refresh tokens; reuse revokes the session | In place, tested |
| RBAC: deny by default, scoped, enforced in the API | In place, tested |
| Input validation on every body, query and parameter | In place, tested |
| Rate limiting: API per route (in memory, RISK-T29) and nginx per IP; nginx overwrites `X-Forwarded-For` | API tested. **nginx written, not run** (C2) |
| Security headers: admin nonce CSP, frame denial, `no-store`, HSTS; API helmet; nginx HSTS (one header, upstream copy hidden) | Admin and API tested. **nginx not run** (C2) |
| TLS (Mozilla intermediate profile), HTTP → HTTPS redirect | Written, **not run** (C2) |
| Secrets: refused at start-up if missing or weak; never logged; env files mode 0600; `APP_ROLE` not in env files | In place; rehearsal log scan clean |
| Production refuses the dev outbox, local media storage, the fake gateway and fake SMS and push | In place, tested (config tests) |
| Staging (`APP_ENV=staging`) allows only the test-mode gateway and its simulator, fake SMS and push; production nginx has no simulator route | In place, tested. Simulator exposure on staging: RISK-R12-02 |
| Payment: signed webhooks, idempotent event ledger, server-side prices, reconciliation; no card data stored | In place, tested. **Real gateway not built** (C1) |
| Tickets: ≥128-bit QR tokens stored only as hashes; single admission under concurrency | In place, tested |
| Audit log: append-only trigger; before and after values; request IDs | In place. Owner can still truncate (SEC-05, accepted) |
| Database roles: migrations as owner, the API as a data-only role | Rehearsed. **Production roles not created** (C5) |
| Object storage: private bucket, server-side encryption, key prefix per environment | Driver tested. **Real bucket not created** (C4) |
| Backups: encrypted, off-server, checksummed, restore drill | Scripts written; drill passed on local data. **No production backup** (C6) |
| Monitoring and alerting | `healthcheck.sh` written. **No external monitor or Sentry** (C7) |
| Upload malware scanning | Not built (SEC-04, accepted for staff-only uploads) |

## 4. Conditions before production

| # | Condition | Owner | Risk |
|---|---|---|---|
| C1 | A real payment gateway (D6), with its webhook secret, test mode passed on staging, then live keys. Refund rules (D11) decided and built. | Founder; Eng lead | RISK-E01, RISK-S09 |
| C2 | Staging deployed on the real host. Then `nginx -t`, the header, TLS and rate-limit checks of guide §5, and a rollback drill (guide §4). | Ops | RISK-R12-01 |
| C3 | `TRUST_PROXY=loopback` and this track's nginx in front of the API (SEC-02, O4) | Ops | RISK-S04 |
| C4 | A private S3 bucket in India with SSE, and an access key limited to that bucket and prefix | Founder; Ops | RISK-T12, RISK-T16 |
| C5 | Production database roles (owner, app, backup), and a production migration plan agreed with the website owner (D5) | Founder; website owner; Ops | RISK-G02, RISK-D04 |
| C6 | A production backup with off-server copy, and a restore drill on it | Ops | RISK-T04 |
| C7 | An external uptime monitor and error alerting | Founder; Ops | RISK-T06 |
| C8 | E-mail provider with SPF, DKIM and DMARC, so tickets and resets are not spoofable or lost | Founder | RISK-NS02 |
| C9 | Recommended: an independent penetration test of the public API and admin site before public launch with real money | Founder | — |
| C10 | Staff sign-in is password only (D31). Restore MFA, at least for Super Admin, or the founder accepts RISK-S22 in writing | Founder | RISK-S22, RISK-R12-09 |

## 5. Accepted residual risks (founder to confirm)

- **In-memory rate limiter.** It resets on restart; one API instance (SEC-03, RISK-T29).
- **No malware scan** of staff uploads (SEC-04).
- **Audit table owner** can truncate the audit log (SEC-05).
- **Prisma CLI advisories** in tooling only (RISK-T31).
- **Single VPS** and no point-in-time recovery for Release 1 (RISK-T05, RISK-T04).
- **No offline check-in.** The paper fallback needs an event-day runbook (RISK-QR05).

The founder signs §1 to accept these and the conditions above.

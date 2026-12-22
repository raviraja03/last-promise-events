# Release 1: staging deployment report

**Audience:** the founder and whoever runs the servers.
**Scope:** the Admin Panel and API track (API, worker, admin website). Customer web and mobile are not part of this deployment.
**Prepared:** Phase 12 (D30), 2026-12-22. Branch `release-1/phase-12-staging`.

## 1. Summary

**No real staging server exists yet.** There is no server access, and the staging hostnames (`staging-api.` and `staging-admin.lastpromiseevents.com`) are not confirmed. By founder decision (D30, answer 1), Phase 12 therefore did two things:

1. **Wrote the complete staging deployment:**
   - systemd units;
   - nginx with TLS and rate limits;
   - environment templates;
   - release, rollback, migration, backup, restore-drill and health-check scripts;
   - a CI template.
   `DEPLOYMENT_AND_ROLLBACK_GUIDE.md` explains how to use them.
2. **Ran a production-like rehearsal** on one workstation with real dependencies: PostgreSQL, Redis with a password, S3-compatible object storage, and SMTP over STARTTLS with a private CA. The rehearsal ran in production mode with `APP_ENV=staging`, with the API, worker and admin website as separate processes. The full end-to-end workflow check then passed: **78 passed, 0 failed, 1 skipped** (refund processing, not built: D11).

The rehearsal found and fixed **two API defects** (§6). Nothing was deployed to any server, and production was not touched.

## 2. What was built in Phase 12

| Area | Change | Where |
|---|---|---|
| Environment | `APP_ENV=staging` keeps every production rule and allows only the test-mode payment gateway and fake SMS and push (D30.1) | `apps/api/src/config/env.schema.ts` |
| Process split | `APP_ROLE=api\|worker\|all`; a separate worker process (`dist/worker.js`) with its own loopback health listener (D30.2) | `apps/api/src/worker.ts` |
| Object storage | S3 driver for media (D30.3); production and staging refuse local disk | `apps/api/src/infrastructure/storage/s3-storage.ts` |
| Readiness | `/health/ready` checks database, Redis and object storage, each time-boxed (D30.4) | `apps/api/src/modules/health/dependency-probes.ts` |
| Environment validation | `check-env` validates a role's environment and prints names only (D30.5) | `apps/api/src/cli/check-env.ts` |
| API contract | The committed OpenAPI document is tested against the code (D30.6) | `apps/api/test/openapi-contract.test.ts` |
| Deployment | systemd, nginx, scripts, env templates, CI template (D30.7) | `deploy/` |
| E2E | A dependency-free workflow check against any deployment, and an SMTP capture sink | `apps/api/scripts/staging/` |

## 3. Rehearsal environment

Everything was bound to `127.0.0.1` and used rehearsal-only secrets, kept outside the repository. No production data, credentials or hosts were used.

| Component | Rehearsal | Planned staging (guide §1) |
|---|---|---|
| API | `node dist/main.js`, `APP_ROLE=api`, port 4100 | systemd `lpe-api@staging`, port 4100 |
| Worker | `node dist/worker.js`, `APP_ROLE=worker`, health port 4101 | systemd `lpe-worker@staging`, port 4101 |
| Admin website | `next start` (production build), port 3111 (3101 was taken by another program) | systemd `lpe-admin-web@staging`, port 3101 |
| PostgreSQL | 17.7, port 55433, database `lpe_staging_rehearsal`. Two roles: `lpe_stg_owner` runs migrations; `lpe_stg_app` (used by the API) gets data access only | Managed or host PostgreSQL, same two-role model |
| Redis | 8.12.2 with a password (`requirepass`), port 6390, database 1, persistence off for the rehearsal | Redis with a password, AOF on |
| Object storage | SeaweedFS 4.59 S3 gateway, port 8333, bucket `lpe-staging-rehearsal`, key prefix `staging` (D30.9: MinIO no longer ships Windows binaries) | S3-compatible bucket in Mumbai (`ap-south-1`), private, SSE |
| E-mail | SMTP capture sink with STARTTLS and AUTH, ports 2525 and 2580, private CA via `NODE_EXTRA_CA_CERTS` | Real e-mail provider (D7: not chosen yet) |
| TLS and nginx | Not exercised (no `nginx` on the workstation) | nginx with Let's Encrypt |
| Node.js | 26.15.0 | 24 LTS, at least 24.7 (RISK-T13) |

Software versions: NestJS 12.7.3, Next.js 16.4.6, Prisma 7.10.1, `@aws-sdk/client-s3` 3.1195.0.

## 4. Deployment steps rehearsed

| Step (guide section) | Result |
|---|---|
| Database roles and grants (§2.4) | Done. The app role has data access only, through default privileges. |
| `migrate.sh status` before migrating (§6) | `prisma migrate status` exited 1 with migrations pending, as the guide expects |
| Apply migrations as the owner role (§6) | All Release 1 migrations applied; status then "up to date" |
| RBAC seed (§2.6) | 61 permissions, 10 role templates |
| First Super Admin (§2.6) | Created with the bootstrap command; MFA enrolled on first sign-in |
| `check-env` for api and worker (§8) | Both passed. A broken environment was refused, naming `MEDIA_STORAGE` and `PAYMENT_FAKE_WEBHOOK_SECRET`. |
| Start API, worker and admin website as separate processes | Done. The BullMQ consumer ran in the worker only. |
| Readiness gate (§5) | API and worker answered **503 naming storage** while object storage was down. They answered **200 (database, storage, Redis up)** once it started, with no restart. |
| Redis authentication | Without the password, Redis refused (`NOAUTH`). With it, the API connected. |
| Object storage credentials | Wrong keys got 403. The live S3 test passed 5/5. |
| Restart with a new build (§3) | Done twice, to ship the two defect fixes. Readiness came back to 200 in about 12 seconds each time. |
| Release and rollback scripts (§3, §4) | **Not run.** They need Linux, systemd and a git mirror. `bash -n` passes on all of them; `shellcheck` was not available. |
| nginx, TLS, certbot (§2.9) | **Not run.** No nginx on the workstation; `nginx -t` not executed. |
| Backup and restore drill (§7) | Drill passed in Phase 11 on production-shaped data (60.6 MB, restored in 58 s). Not repeated here. |

## 5. Results

### 5.1 End-to-end workflow check

Command: `apps/api/scripts/staging/e2e.mjs` against the rehearsal (API, admin website, capture mailbox). Evidence: `docs/release-1/evidence/E2E_REHEARSAL_2026-12-22.md`.

| Run | Passed | Failed | Skipped | What changed before the next run |
|---|---|---|---|---|
| 1 | 44 | 34 | 1 | Most failures cascaded from object storage being down. Fixed: storage, sign-in throttling in the script, the refresh-replay grace period, response shapes. |
| 2 | — | — | — | Stopped early: event publishing needed a longer reason (≥ 5 characters), and booking cascaded from it. Script fixed. |
| 3 | 77 | 1 | 1 | **Real defect found:** the booking search matched by phone digits (§6.1). API fixed. |
| 4 | **78** | **0** | **1** | Final. The skip is refund processing (not built, D11). |

Covered areas, success and failure paths:
- platform;
- staff login;
- RBAC (five invited roles);
- MFA (TOTP, recovery codes, refresh rotation and replay);
- event creation and publishing;
- enquiries and CRM;
- booking and payment;
- the refund refusal;
- tickets, QR codes and check-in;
- notifications through the worker and SMTP;
- support, reports and the audit log;
- the admin website;
- sign-out.

The scenario-by-scenario table is in `UAT_REPORT.md`.

### 5.2 Security observations in the rehearsal

- **No secret in any log or report.** After run 4, the API, worker, admin and mail-sink logs and the E2E reports were searched for the values of 8 secrets from the environment files and for the Super Admin password. The 8 are every variable whose name contains SECRET, PASSWORD, KEY or TOKEN, plus the database and Redis URLs, with values of 12 characters or more. There were no hits. Failures are logged by error code, for example a storage outage as `ECONNREFUSED` only.
- **No error-level log lines** in the API or worker during run 4.
- Swagger UI answers 404. The dev outbox answers 404.
- The admin website sends a nonce-based CSP, `X-Frame-Options: DENY`, `Cache-Control: no-store` and HSTS. Pages redirect to sign-in without a session.

### 5.3 Automated tests

`npm run verify` (lint, typecheck, tests, build) on 2026-12-22: **16 of 16 tasks successful.** API 201 tests: 200 passed, 1 skipped (the live S3 test, which runs only when `TEST_S3_*` is set). Admin website: 39 of 39. Root: 12 of 12. It includes:
- 3 new OpenAPI contract tests;
- the S3 driver tests: stub, plus live against SeaweedFS, 5/5;
- the regression tests for both defects.

## 6. Defects found and fixed

| ID | Defect | Severity | Fix | Test |
|---|---|---|---|---|
| UAT-D1 | **Staff booking search returned the wrong booking.** Searching `LPB-BTMXKJ4F` also matched any buyer phone containing "4" (the digits of the reference), newest first. In run 3, a staff "cancel" landed on a different, unpaid booking. | **High** (staff act on the wrong booking) | Phone search only for phone-shaped text: no letters, at least 4 digits | `bookings-payments.test.ts`: a reference search returns that booking only |
| UAT-D2 | **The public API could not start a booking.** `POST /public/bookings` needs `eventId`, but neither public event endpoint returned the event's `id`. Found while writing the integration handover. | **High** (customer integration blocked) | Additive: `id` on `GET /public/events` items and `GET /public/events/{slug}` | `catalogue-cms.test.ts` |

## 7. What was not validated, and why

| Item | Why | Closes when |
|---|---|---|
| A real server, DNS and TLS | No server access; staging names not confirmed | The founder provides a host and confirms DNS; follow guide §2 |
| systemd units, the release, rollback and health-check scripts | Linux-only; the workstation is Windows | First staging deployment; run the rollback drill (guide §4) |
| nginx configuration, rate limits and the allow-list | No nginx locally | `nginx -t` and the guide §5 checks on staging |
| `shellcheck` on the scripts | Not installed | CI template step, or once on the server |
| A real e-mail provider (SPF, DKIM, DMARC) | Provider not chosen (D7) | Account and DNS records |
| Real S3 provider and region | Account not created | Bucket per guide §2.5 |
| Concurrency under several API instances | One instance in Release 1; the rate limiter is in memory (RISK-T29) | Not needed for Release 1 |
| Staff UAT | Needs real staging | `UAT_REPORT.md` §4 |

## 8. Clean-up

All rehearsal processes (API, worker, admin website, PostgreSQL, Redis, SeaweedFS, mail sink) were started by this track and stopped at the end of Phase 12. The rehearsal database, buckets and secrets live only in a scratch folder outside the repository. Nothing was pushed to `launching-soon`, nothing was merged, and nothing was deployed.

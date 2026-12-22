# apps/api: Last Promise Events API

NestJS 12 modular monolith (ADR-004) for Release 1. It serves the versioned JSON API at `/api/v1` for the admin web app, the customer website (through its BFF) and the mobile app.

**Status:** foundation (D21), **staff authentication and RBAC** (founder "Phase 4", D22) the **event catalogue and CMS** (founder "Phase 5", D23) **enquiries, CRM and event operations** (founder "Phase 6", D24) **ticket bookings with seat holds and a fake payment gateway** (founder "Phase 7", reduced scope, D25) and **issued tickets, QR codes and gate check-in** (founder "Phase 8", D26). It has not been deployed. The website's existing Next.js API routes are unchanged and remain the live API.

**Built for staff:**

- password sign-in (Argon2id), TOTP MFA and recovery codes
- rotating sessions
- invitations and password reset (to a development email outbox)
- roles, grants, overrides, scopes and the append-only audit log

**Built for the catalogue (no booking or payment yet):**

- cities, categories, tags, venues and a media library (images verified from their bytes)
- events with schedule, gallery, ticket types (base prices) and a review and publish workflow with status history
- CMS pages, policies, blog posts, banners, FAQs and testimonials
- a read-only public API for published content
- media is stored on local disk in development (`MEDIA_LOCAL_DIR`). Production refuses to start until an S3 driver exists (RISK-T16).

**Built for enquiries, CRM and operations (no payment processing):**

- enquiry triage, assignment, status rules and conversion to leads (website enquiries keep arriving through the website, unchanged)
- customer profiles with duplicate detection by e-mail or phone, merging and interaction history
- the lead pipeline, requirements, and proposals with line items, tax, revisions and staff-recorded decisions
- internal notes, follow-ups and private files on enquiries, leads, customers and projects
- managed-event projects: team, tasks, run sheet, budget lines, expense records and incidents
- record-based scopes: sales executives see only what is assigned to them (`ASSIGNED_LEAD`)

**Built for tickets and check-in (online only):**

- one ticket per seat, issued when a booking is confirmed, with an opaque QR token stored only as a hash (`TICKET_QR_SECRET`)
- cancellation (void only) and reissue, QR display for staff (audited), and the buyer's tickets through their booking link
- the gate scan API (camera or typed number) with a 4-hour window, single admission, a log of every scan and undo
- attendance and check-in reports by event

**Requirements and setup:**

- Node ≥ 24.7.
- First run, against a database the owner has migrated: `npm run build`, then `npm run seed:rbac` and `npm run seed:super-admin` (interactive).
- Tests run on an in-memory PGlite with every migration applied; `npm test` needs no database.
- To run the same suites on real PostgreSQL (true parallel races), set `TEST_POSTGRES_URL` to a **disposable** server where the user may create databases; each suite gets its own database, dropped afterwards (D29). On a small machine add `--test-concurrency=1`.
- Performance tooling (D29): `scripts/perf/seed-volume.sql` seeds a production-shaped volume into a disposable `lpe_qa*`/`lpe_perf*` database (it refuses any other name); `scripts/perf/load.mjs` measures p50/p95/p99 at fixed concurrency against a local API. Results: `docs/architecture/RELEASE_1_HARDENING_REPORT.md`.

**Read first:** [`docs/architecture/API_DEVELOPMENT_GUIDE.md`](../../docs/architecture/API_DEVELOPMENT_GUIDE.md), which covers the conventions, error codes, pagination, auth and the new-endpoint checklist.

## Quick start

```bash
# from the repository root
npm ci
cp apps/api/.env.example apps/api/.env     # optional; defaults work without a database
npm run api:dev                            # http://127.0.0.1:4000/api/v1/health/live
```

Swagger UI: `http://127.0.0.1:4000/api/v1/docs` (off in production unless `SWAGGER_ENABLED=true`).

## Scripts (`npm run <script> --workspace apps/api`)

| Script                              | Purpose                                                                                   |
| ----------------------------------- | ----------------------------------------------------------------------------------------- |
| `dev`                               | Generate the Prisma client, then `tsc --watch` + `node --watch`                           |
| `build` / `start`                   | Compile to `dist/` / run `dist/main.js`                                                   |
| `start:worker`                      | Run `dist/worker.js`: notification delivery and the hold sweep, no HTTP routes (D30.2)    |
| `check:env`                         | Validate the environment for `APP_ROLE` and print names and rules, never values (D30.5)  |
| `typecheck`, `lint`, `format:check` | Static checks                                                                             |
| `test`                              | Compile and run unit and HTTP tests with `node --test` (no database needed)               |
| `openapi`                           | Build and write `openapi.json`                                                            |
| `prisma:generate`                   | Generate the client read-only from the root `prisma/schema.prisma` (skips when unchanged) |

## What is in place

- **Config:** zod-validated environment (`src/config`). The process refuses to start on errors, and messages never contain values.
- **Pipeline:** `/api/v1` URI versioning; success and error envelopes; Standard Schema (zod) validation → `422 VALIDATION_FAILED` with `fields`; JSON-only bodies with a size limit.
- **Security:** Helmet (strict CSP for JSON), CORS allow-list (off by default), rate limiting (`429` + `Retry-After`), no proxy trust by default.
- **Auth:** global `AuthGuard` + deny-by-default `PermissionGuard`, with `@Public()` / `@RequirePermission()` / `@RequireAnyPermission()` (read-only reference data).
- **Catalogue and CMS (D23):** `catalogue` (cities, categories, tags, venues), `media` (raw image upload with byte sniffing, `ObjectStorage` port with a local development driver), `events` (events, schedule, gallery, ticket types, review and publish workflow, status history) and `cms` (pages, policies, blog posts, banners, FAQs, testimonials), plus a read-only public API. Reference: `docs/architecture/CATALOGUE_CMS_API.md`.
- **Enquiries, CRM and operations (D24):** `enquiries` (triage and conversion over the website's `event_enquiries`), `crm` (customers, leads, proposals, notes, follow-ups, attachments, and the record registry the other two use) and `operations` (projects and their work). Reference: `docs/architecture/CRM_OPERATIONS_API.md`.
- **Bookings and payments (D25, test mode):** `bookings` (guest and staff bookings, seat holds, expiry sweep, cancellation, payment outcomes) and `payments` (gateway port with a **fake gateway only**, signed and idempotent webhooks, reconciliation and issues); seat counters are in `events` (`TicketInventoryService`). Production refuses the fake gateway. Reference: `docs/architecture/BOOKINGS_PAYMENTS_API.md`.
- **Tickets and check-in (D26):** `tickets` (issuing, QR tokens and SVG via `qrcode-generator`, cancel and reissue, the gate scan, undo, attendance and logs). Bookings call it to issue and cancel tickets; it never imports bookings. Reference: `docs/architecture/TICKETING_CHECKIN_API.md`.
- **Notifications and support (D27):** `notifications` (template catalogue with staff overrides, validated variables, a database-backed queue with leases and backoff, BullMQ via `bullmq` and `ioredis` only when `REDIS_URL` is set, e-mail through SMTP via `nodemailer` or the dev outbox, SMS and push behind fake providers, delivery logs, retries, rate limits, monitoring) and `support` (tickets from the contact form, booking links and staff; replies, internal notes, assignment, escalation, resolution). Bookings, tickets and payments queue their messages through it. Reference: `docs/architecture/NOTIFICATIONS_SUPPORT_API.md`.
- **Reports (D28):** `reports` (the dashboard; event, booking, finance, CRM and operations reports; ten CSV exports streamed by keyset and audited), read-only over the `report_*` views, which carry no customer contact details. No summary tables; IST days, at most 366 days a range, at most 50,000 rows an export. Reference: `docs/architecture/REPORTING_API.md`.
- **Hardening (D29):** UTC database sessions, a 10 s pool wait with 503 + Retry-After on exhaustion, a bulkhead for report SQL, a loopback-only dev outbox, a production `TRUST_PROXY` warning and two list indexes. Security, QA and performance results: `docs/architecture/RELEASE_1_HARDENING_REPORT.md`; backups: `docs/architecture/BACKUP_AND_RESTORE_RUNBOOK.md`.
- **Observability:** pino JSON logs with correlation IDs (`X-Request-Id`).
- **Database:** Prisma client generated from the shared schema. The staff (D22), catalogue and CMS (D23), CRM and operations (D24), booking and payment (D25), ticket and check-in (D26) and notification and support (D27) tables are additive sections, each with a migration that the database owner applies; the API itself never migrates. Lazy connection.
- **Probes:** `/api/v1/health/live` and `/api/v1/health/ready` (`503` when the database is unavailable).
- **Shutdown:** graceful shutdown with a timeout.
- **Modules:** 19 domain module boundaries in `src/modules`. Architecture tests enforce index-only imports and an access policy on every route.

## Ownership

This app belongs to the Admin/API track (`docs/architecture/OWNERSHIP_AND_CLEANUP_AUDIT.md` §5). It must not change the website (repository root) or `apps/mobile`. Until database ownership (P1-C5) is decided, the root Prisma schema changes only by additive, founder-approved sections (D22, D23, D24); the API never runs migrations.

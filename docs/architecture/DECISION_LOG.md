# Release 1 — Decision Log

**Created:** 2026-12-18 · Kept current at every gate.

**Phase 0 verdict (founder, 2026-12-18):** **PASS WITH ACCEPTED RISKS.**
**Phase 1:** G1 is satisfied (D1–D17 are decided or deferred, 2026-12-18). **Milestone 1.1 only is authorised.** Each later milestone needs separate approval. No production change, migration or deployment is authorised.
**Phase 1 re-scope (founder, 2026-12-18, D18–D19, §4):** this track now covers **Admin Panel and Backend API only**. Customer web and mobile belong to the other developer's track. The unapproved local Milestone 1.2 was backed up and restored (`OWNERSHIP_AND_CLEANUP_AUDIT.md`). **Phase 2 needs explicit approval.**

## 1. Decided

| ID | Decision (founder, 2026-12-18) | Applied in | Migration impact | Business impact |
|---|---|---|---|---|
| **D1** | `launching-soon` is the R1 development branch. Verify a clean tree and the exact commit. No merge or push without approval. | Plan §1, Audit §2.1, RISK-P01 closed | Commit verified: `38a298f3f88c2939cd3136e7113cb58a51c4bd3d`. Switched with `git switch -c launching-soon --track origin/launching-soon` on 2026-12-18, after a hash-verified backup of `docs/` outside the repository. The docs are committed locally (`03e0c1f`, `38700e2`) and not pushed. | Settles the code baseline. The mobile app, identity and packages are reused, so less rework. |
| **D2** | Retain the marketplace code. Exclude it from R1. Never delete tables, migrations, APIs or data. Isolate it. | ADR-011, ADR-003, ADR-005 §4, API plan §7, RISK-P02 closed, new RISK-D08 | **No renames or drops.** R1 uses `catalogue_events` instead of `events`. Shared tables (users, sessions, audit, media, push) change **additively only**. Runtime flags `FEATURE_MARKETPLACE` and `EXPO_PUBLIC_FEATURE_MARKETPLACE`; marketplace tests stay in CI. About +0.5 ew. | The R2 asset is preserved. Users and store reviewers never see it in R1. Small ongoing maintenance cost. |
| **D3** | NestJS + TypeScript modular monolith. No microservices. Incremental migration. Existing functionality stays operational until its replacement is tested and approved. | ADR-004, RISK-A01 closed | A new `apps/api` and `apps/worker`. Legacy Next.js routes are retired one by one, first disabled by flag, then deleted in a later approved PR. The marketplace routes stay in place. | Matches the TRD (guards, OpenAPI, workers). A strangler migration means no service gap during the transition. |
| **D4** | npm workspaces + Turborepo. Layout: `apps/{customer-web, admin-web, mobile, api, worker}` + `packages/*`. Preserve the code and migrate incrementally. | ADR-001, ADR-002, RISK-T08 reduced | Five ordered PRs (ADR-001 §2). The website moves to `apps/customer-web` along with the deploy-path change. A single root `package-lock.json`. | Keeps the npm-only rule, so lower tooling risk than pnpm. |
| **D5** | Keep the Ubuntu VPS, PostgreSQL + Prisma. Add Redis + BullMQ. S3-compatible storage (evaluate R2 vs S3). GitHub Actions, nginx. Separate staging and production. Verify the migration state; never make a destructive production change without approval and a verified backup. | ADR-010, ADR-005, RISK-T12 | A read-only `prisma migrate status` on every shared DB before any R1 migration. The storage driver is built against the S3 API. New infrastructure: Redis, buckets, staging host. | Low hosting cost. The VPS stays a single point of failure (accepted for the pilot). The data-residency question goes with D15. |
| **D14** | Read-only diagnosis of the 502 is authorised. No restart, change or redeploy without a fix plan and rollback approved. | `INCIDENT_502_DIAGNOSIS.md`, RISK-O01 → Mitigating | None (no change made). | The site has been down ≥ 2 days and no enquiries are received. **Approving the fix (G0) is the highest-value action available now.** |

**Additional founder instructions, applied:**
- WhatsApp is out of R1 (C3).
- Marketplace data and functionality are preserved (D2).
- R1 scope = customer web, mobile, event management, bookings, payments, tickets, check-in, admin, CRM and RBAC.
- No implementation while D6–D17 are unresolved (G1). Satisfied on 2026-12-18 (§3).
- No push, merge, deploy or production change.

## 2. Document conflicts C1–C8: resolved

| # | Conflict | Resolution | Basis |
|---|---|---|---|
| C1 | TRD: NestJS vs the repo's prior docs: "one backend = Next.js" | NestJS modular monolith. The prior docs are superseded and marked historical in Phase 1. | D3 |
| C2 | PRD excludes the marketplace and messaging; the repo implements them | Excluded from R1, retained and flag-isolated | D2 |
| C3 | ADM-18 lists WhatsApp templates in R1; NOT-04 is R2 | **WhatsApp out of R1.** ADM-18 in R1 = email, push and SMS templates. | Founder instruction 2 |
| C4 | Permission action names differ between the PRD and the TRD | The registry uses the PRD superset (`cancel`, `postpone`, `refund`, `adjust`, `check_in`, `undo_check_in`); every TRD action maps onto it | Architecture (superset is lossless) |
| C5 | PRD "no native admin app" vs TRD camera permission | Admin-web browser scanner; no camera permission in the customer app | ADR-003; devices in D10 |
| C6 | The Milestones document expects `docs/PRD.md` etc. | **Renamed** with `git mv` (D17, 2026-12-18); all references updated; content unchanged. | D17 |
| C7 | "R1/R2" in `docs/launch/*` means the website launch gates | In this documentation set "R1" always means PRD Release 1. A historical banner is added to `docs/launch/*` and `docs/mobile/*` in a later Phase 1 documentation milestone (1.11). | ADR-011 §6 |
| C8 | PRD "SMS as selected" vs NOT-03 SMS/OTP in R1 | SMS in R1 for OTP and critical transactional messages, **conditional on DLT**. If DLT is late, OTP falls back to email and the gap is reported. | D7 |

## 3. Decisions D6–D17: decided or deferred (founder, 2026-12-18, second approval)

The founder approved the recommendations below, with the clarifications recorded here. **Gate G1 is satisfied:** every decision from D1 to D17 is now decided or explicitly deferred. **Only Milestone 1.1 is authorised.** Each later Phase 1 milestone needs its own approval, and no production change, database migration or deployment is authorised.

### 3.1 Decided

| ID | Decision | Conditions and clarifications | Applied in |
|---|---|---|---|
| **D7** | Providers | **Approved:** a Sentry foundation; start Indian SMS DLT registration now; select the email provider **before Phase 2**. Provider secrets never go in source code, logs or Git. **Sentry data handling must be reviewed and sensitive-data scrubbing configured:** no request bodies, cookies, authorisation headers, OTPs, tokens or PII in events; `sendDefaultPii: false`; a `beforeSend` scrubber; server-side scrubbing rules. | ADR-010 §9, `DATA_FLOWS_AND_STORAGE.md` §4 |
| **D13** | Domains and identifiers | **Approved:** `admin.lastpromiseevents.com` and `api.lastpromiseevents.com`. **`com.lastpromise.app` is approved only subject to** (a) verifying the identifier is available, and (b) confirming the company controls the Apple Developer and Google Play accounts. **Do not assume any DNS record, TLS certificate or app identifier already exists.** Each is verified before use. | ADR-002, ADR-003, ADR-010 §1 |
| **D15** (storage part) | Storage technical default | **Approved as the technical default:** **AWS S3, Mumbai (`ap-south-1`)** for private files and anything containing personal data. **Cloudflare R2 only for public media, and only after legal review confirms it is suitable.** **This is a technical default, not a confirmation of legal compliance.** Data flows, storage regions, backups and third-party processing are documented for legal review. | ADR-010 §4, `DATA_FLOWS_AND_STORAGE.md` |
| **D16** | Team and timeline | **Approved:** plan for 2–3 engineers with part-time QA. Recalculate the timeline after Phase 1 from actual progress. **No fixed launch date is committed.** | Execution plan §3 totals |
| **D17** | Document naming | **Approved and done:** renamed with `git mv` to `docs/PRD.md`, `docs/TRD.md` and `docs/RELEASE_1_MILESTONES.md` (commit `38700e2`); references updated; content unchanged. | This log C6 |

**Architecture conflicts raised by the Phase 1 prompt, resolved by the founder:**

| # | Conflict | Resolution |
|---|---|---|
| P1-C1 | The Phase 1 prompt names `packages/shared-types`, `shared-validation`, `shared-config`, `shared-utils` and `ui`; ADR-001 keeps the existing packages | **ADR-001 is authoritative.** Keep `@lp/contracts`, `@lp/brand`, `@lp/utils`, `@lp/api-client`, `@lp/mobile-core` and `@lp/ui-native`. Add `packages/config` and `packages/db`. Do not rename existing packages. Preserve React Native Metro compatibility. |
| P1-C2 | The Phase 1 prompt lists separate Roles, Permissions, CheckIn and Uploads modules; ADR-004 differs | **ADR-004 is authoritative:** RBAC is one module and media is one module. CMS, support, reviews, operations, reports and settings arrive in their implementation phases. |

### 3.2 Deferred

There are no calendar dates yet, because D16 re-baselines the timeline after Phase 1. Each deferral's **required approval date is the entry gate of the phase named**: the founder must decide it before that phase starts. The calendar date for each gate is set in the post-Phase-1 re-baseline.

| ID | Deferred decision | Required approval by | Interim instruction |
|---|---|---|---|
| D6 | Payment gateway: final integration decision | **Phase 5 entry gate** | Preliminary Razorpay onboarding may begin now, **with no application integration**. **Still open (2026-12-21):** Phase 7 built a gateway port with a fake provider only, by founder instruction (D25); there is no Razorpay code, and production refuses the fake gateway. |
| D8 | Customer authentication methods | **Phase 2 entry gate** | None. Phase 1 builds only auth placeholders. |
| D9 | Staff roles, permissions and limits | **Phase 2 entry gate** | The architecture supports RBAC from the start (ADR-007); no grants are seeded in Phase 1. |
| D10 | Check-in device strategy | **Phase 6 entry gate** | **Decided for Phase 8 (founder, 2026-12-21, D26):** staff phones running the admin panel in the browser (camera plus typed ticket numbers), online only, with a paper fallback when the network fails. No offline mode and no dedicated devices. The event-day runbook for the paper fallback still needs sign-off (RISK-QR05). |
| D11 | Fees, GST and refund policy | **Phase 5 entry gate**, and **CA review must be complete before any payment implementation** | **Still open (2026-12-21):** by founder instruction (D25), bookings record fee and GST as zero and mark every total provisional, and there are no refunds. No real payment can be taken until D6 and D11 are decided. |
| D12 | Initial event formats | **Phase 4 entry gate** | — |
| D15 (legal part) | Privacy policy, terms, data retention, refund policy; legal suitability of R2 | **Phase 5 entry gate**, or the relevant launch gate (G-Launch) if later | Legal review uses `DATA_FLOWS_AND_STORAGE.md`. |

## 4. Phase 1 re-scope: development-track ownership (founder, 2026-12-18)

Source: the founder's instruction "Phase 1 — Repository cleanup and architecture foundation" (2026-12-18). Audit and evidence: `OWNERSHIP_AND_CLEANUP_AUDIT.md`.

### 4.1 Decided

| ID | Decision | Applied in | Effect on earlier decisions |
|---|---|---|---|
| **D18** | **Track ownership.** This development track works **exclusively on the Admin Panel and the Backend API**. It does not modify the customer web application or the mobile application, which belong to the other developer's track. This track's unauthorised changes inside those apps are backed up outside the repository and restored. The other developer's work is preserved. A change of uncertain ownership is reported, not touched. | Audit §2–§3; ownership boundaries in audit §5; execution plan §3 Phase 1 | Narrows D4/ADR-001 for this track: the website move (ADR-001 §2 step 3) and the mobile workspace step (step 2) are no longer this track's work (P1-C3). D2 flags inside customer web and mobile move to the other track (P1-C4). |
| **D19** | **Branches.** Never push to `launching-soon`. Every phase gets its own branch off the latest work (`release-1/phase-N-<topic>`; Phase 1: `release-1/phase-1-foundation`). A phase's branch is pushed only after the founder approves that push. Nothing is merged into `launching-soon` or `main` without approval. | Audit §1.2 | Refines D1: `launching-soon` stays the R1 **base** (`38a298f`), but no work is pushed to it. |

**Restrictions carried with D18 (Phase 1):** no admin features, no backend features, no change to customer web or mobile, no production change, no database migration, no deployment.

### 4.2 Conflicts raised by D18: founder decision required

| # | Conflict | Recommendation | Needed by |
|---|---|---|---|
| P1-C3 | ADR-001 §2 steps 2–3 (mobile into the workspace; website to `apps/customer-web`) and the D4 target layout need changes in apps this track no longer owns. | **The website stays at the repository root for this track's purposes.** New apps go under `apps/admin-web`, `apps/api` and `apps/worker` anyway. Milestone 1.1 already proved the root can be the website and the workspace root at once. Steps 2–3 move to the Customer/Mobile track, if and when that track schedules them. | Before Milestone 1.3 |
| P1-C4 | D2 marketplace isolation (`FEATURE_MARKETPLACE`, `EXPO_PUBLIC_FEATURE_MARKETPLACE`) and its Phase 1 exit criterion ("marketplace routes 404 with the flag off") need changes in customer web and mobile. | Transfer it to the Customer/Mobile track. The withdrawn implementation (3 layers + a classification test) is in the backup and can be offered as a reference. **This track's Phase 1 exit gate drops this criterion.** | Before the Phase 1 exit gate |
| P1-C5 | **Database ownership.** The Prisma schema and the migration history live in the website's `prisma/` folder. ADR-005 and Milestone 1.7 move them to `packages/db`, which `apps/api` needs. Two schemas or two migration histories against one database would be unsafe. | Keep **one** schema and **one** migration history with **one** named owner. Recommended: hand over `prisma/` to `packages/db`, owned by the Admin/API track, in a single PR that the other developer reviews (website keeps importing the generated client). Until then this track writes no schema and no migrations. | Before Milestone 1.7, and in any case before Phase 2 |
| P1-C6 | The legacy admin (`/admin`, `/api/admin`) and legacy API (`/api/v1`) are Admin/API concerns but sit in the website's code. ADR-002 §3 and ADR-004 §3 retire them behind flags, and the XFF fix (RISK-S04) is in `src/lib/enquiries/security.ts`. | This track builds the replacements only. Retiring a legacy route (G-Legacy) and the XFF fix are done by the customer-web owner, or with their written agreement. | Phase 2 (first replacement); RISK-S04 now |
| P1-C7 | The root `package.json` is both the website's manifest and the workspace root, so adding `apps/api` etc. edits a file the other track owns. Hoisting new dependencies could also change the website's lockfile resolution. | Allow additive edits only (workspace entries, root scripts that target only this track's workspaces). Every PR includes a lockfile diff review and a website `build` check. | Before Milestone 1.3 |
| P1-C8 | Milestone 1.1 (authorised, committed `af069a9`, `d349a1b`) added fields and scripts to the root `package.json` and stopped tracking generated files under `src/`. These are website paths. | **Keep.** The changes are additive, already authorised, and verified (`npm run verify` 8/8; website source identical to `38a298f`). Revert only on instruction, as its own approved step. | Founder confirmation |
| P1-C9 | Commit `ba2cb57` ("port read from .env file", 2026-12-03, raviraja03 account) touches website files but predates this track. | Treat it as part of the customer-web baseline and do not revert it. | Founder confirmation |

## 5. Admin panel foundation (founder, 2026-12-19)

| ID | Decision | Applied in | Notes |
|---|---|---|---|
| **D20** | **Build `apps/admin-web` as the independent admin application** (founder instruction "Phase 2 — Admin Panel Foundation"): Next.js + TypeScript shell, layout, navigation for 16 groups (configurable by permissions), loading/empty/error states, login screens and protected-route architecture. No admin features, no full RBAC, no insecure mock authentication in production, no change to customer web or mobile, no deployment. | `apps/admin-web/**`; branch `release-1/phase-2-admin-foundation` | **Numbering:** the founder's "Phase 2" is this track's admin-web milestone (execution plan Milestone 1.3, plus the admin-web navigation and states from plan Phase 3). Plan Phase 2 (identity, auth and RBAC in `apps/api`) is still to come and needs its own approval. |

**How D20 was applied within D18 and P1-C7:**
- **Root files changed additively only:** `apps/admin-web` added to `workspaces`; `admin-web:dev|build|start` scripts; `admin-web#typecheck` and `admin-web#build` in `turbo.json`. The lockfile gains only the workspace link and `prettier@3.10.3`.
- **Formatting:** Prettier is adopted **for admin-web only** (`format:check`). Repository-wide adoption is still a separate decision (`docs/WORKSPACES.md`).
- **Styling:** CSS Modules instead of Tailwind. The website's Tailwind v4 build scans the whole repository, so Tailwind classes in admin-web would change the customer site's CSS output.
- **Authentication:** the default `api` mode fails closed until `apps/api` exists. A clearly marked `development-placeholder` mode is refused under `NODE_ENV=production` (verified: a production server refuses to serve).

## 6. NestJS backend foundation (founder, 2026-12-19)

| ID | Decision | Applied in | Notes |
|---|---|---|---|
| **D21** | **Build the `apps/api` NestJS foundation** (founder instruction "Phase 3 — NestJS Backend Foundation"): bootstrap, zod config, validation, exception filter, response envelope, `/api/v1` versioning, pino logging with correlation IDs, CORS, security headers, rate limiting, Swagger, health/readiness, Prisma integration, graceful shutdown, and the 19 module boundaries. No business endpoints, no destructive database change, no migration, no deployment, no customer-web or mobile change. | `apps/api/**`, `docs/architecture/API_DEVELOPMENT_GUIDE.md`; branch `release-1/phase-3-api-foundation` | **Numbering:** the founder's "Phase 3" is execution-plan Milestone 1.4 (`apps/api` skeleton). Plan Phase 2 (identity, sessions, RBAC tables) is still to come and needs P1-C5 for any new table. |

**Engineering choices made under D21** (reversible; flagged for founder review):

| # | Choice | Why |
|---|---|---|
| D21.1 | **Envelopes:** success `{ success: true, data, meta?, requestId }`; error `{ success: false, error: { code, message, details[], fields? }, requestId }`. `fields` (first message per path) appears on `VALIDATION_FAILED` only. | TRD §6 shape, plus `fields` so `@lp/api-client` and the mobile contract keep working unchanged. |
| D21.2 | **Error codes:** the TRD §6 list plus the codes the website's v1 routes already use (`SESSION_EXPIRED`, `INVALID_CREDENTIALS`, `ALREADY_EXISTS`, `PAYLOAD_TOO_LARGE`, `UNSUPPORTED_MEDIA_TYPE`, `UPGRADE_REQUIRED`, …). Validation failures are **422**. | One vocabulary across old and new APIs eases the strangler migration. |
| D21.3 | **Validation:** zod v4 through Nest 12's built-in Standard Schema pipe (`@Body({ schema })`); OpenAPI generated from the same schemas by `@nestjs/swagger` 12. No `class-validator`, no `@nestjs/config`. | ADR-004 asks for zod; the built-in support avoids a third-party adapter. |
| D21.4 | **Health under `/api/v1/health/*`** (the plan table showed `/health/*`); **Swagger at `/api/v1/docs`**, off in production by default. | One prefix for nginx to route to the API host. |
| D21.5 | **Build tooling:** ESM (`module: nodenext`), plain `tsc`, `node --test`; no Nest CLI, Jest or SWC. Prettier for `apps/api` only. | NestJS 12 is ESM-only; this keeps the toolchain small and matches admin-web's `node --test`. |
| D21.6 | **Prisma, read-only:** the API generates its own client from a copy of the root `prisma/schema.prisma` (only the output path rewritten) into an ignored folder. It never edits the schema and never migrates. | Respects P1-C5 / RISK-G02 while giving the API typed access. |
| D21.7 | **Secure defaults:** bind `127.0.0.1:4000`; CORS off; `TRUST_PROXY` off (`true` refused); `DATABASE_URL` required in production; deny-by-default guards with no auth bypass (`NoSessionAuthenticator` → 401). | ADR-006/007, RISK-S04 lesson. |

**How D21 was applied within D18 and P1-C7:** root files changed additively only: `apps/api` added to `workspaces`; `api:dev|build|start` scripts; `api#lint|typecheck|build|test` in `turbo.json`. The lockfile gains only new packages (NestJS 12.7.3, `@nestjs/swagger` 12.1.3, `@nestjs/throttler` 6.8.0, `nestjs-pino` 5.3.2, pino 10.4.0, helmet 9.0.0, `@types/express` 5.0.6 and their dependencies). **No existing package changed version**, checked entry by entry against the pre-install lockfile. The `@scarf/scarf` postinstall (telemetry, pulled in by `swagger-ui-dist`) stays blocked by npm's `allowScripts`.


## 7. Staff authentication and RBAC (founder, 2026-12-19)

| ID | Decision | Applied in | Notes |
|---|---|---|---|
| **D22** | **Build staff authentication and RBAC** (founder instruction "Phase 4 — Staff Authentication and RBAC"). The founder's four answers (2026-12-19) were: (1) additive tables in the root `prisma/` schema with one new migration, applied only to a local test database and reviewed by the website owner before merge; (2) seed the 10 role templates and the permission registry with **no grants**, plus a draft matrix that is not applied; (3) an email port with a development outbox, and production refuses to start without a provider; (4) **ADR-006 and ADR-007 accepted as written for staff.** D8 (customer login) stays deferred. | `prisma/schema.prisma` (appended section), `prisma/migrations/20261219120000_staff_auth_rbac/`, `apps/api/**`, `apps/admin-web/**`, `docs/architecture/RBAC_DRAFT_ROLE_MATRIX.md`; branch `release-1/phase-4-staff-auth-rbac` | The founder's "Phase 4" is the **staff half** of execution-plan Phase 2. The customer half (OTP, consent, mobile refresh) is still to come. |

**Engineering choices made under D22** (reversible unless noted; flagged for founder review):

| # | Choice | Why |
|---|---|---|
| D22.1 | **Staff are a separate population in new tables** (`staff_accounts`, `staff_sessions`, …), not a `user_type` column on `users`. This deviates from ADR-006 §1. | Answer (1) allows additive changes only, and the website's `users`, `user_sessions` and `audit_log` stay untouched. A person who is both customer and staff gets two accounts, as ADR-006 intends. |
| D22.2 | **Values taken from the ADRs:** opaque 15-minute access tokens; rotating refresh tokens with reuse detection; sessions idle 30 min, absolute 12 h; TOTP mandatory unless every role is Viewer, and always for Super Admin; Argon2id; invitation-only staff accounts; first Super Admin from `seed:super-admin`. | Answer (4). |
| D22.3 | **Proposed values the ADRs do not fix:** 5 failed sign-in steps lock an account for 15 min. Per-IP limits are 10 sign-in attempts per 15 min, 5 reset emails per 15 min and 30 refreshes per min. Lifetimes: MFA challenge 5 min (5 attempts), enrolment 15 min, reset link 30 min, invitation 72 h. Passwords are 12–128 characters, not equal to the email, with no composition rules (NIST 800-63B). Argon2id parameters are m=19 MiB, t=2, p=1 (OWASP minimum), to be tuned on the VPS CPU (ADR-006 §6). | **Need founder confirmation.** None of them is a permission or a financial limit. |
| D22.4 | **Refresh grace window of 10 s.** A rotated refresh token presented again within 10 s gets the same successor pair (two tabs refreshing at once). After that, reuse revokes the whole session and is audited. The successor pair is kept AES-GCM-encrypted only for that window. | Concurrent tabs would otherwise log staff out spuriously. |
| D22.5 | **Revocation on every access change.** Any change to a role, a role's grants, an override, a scope, the status or the department signs the staff member out. This includes grants that *add* access (ADR-006 §7, "as written"). Grants are read per request with no cache, so removals take effect at once anyway. | Answer (4). |
| D22.6 | **Permission registry holds only the 12 keys enforced today** (`rbac.*`, `audit.read`). Keys are `<module>.<resource?>.<action>` with underscores (`tickets.check_in`). ADR-006's `users.sessions.revoke` is named `rbac.sessions.revoke`, under the module that enforces it. Other modules register their keys when they ship. Until then only Super Admin sees those admin-web sections. | Answer (2): no invented permissions. |
| D22.7 | **MFA reset requires the actor to be a Super Admin** and never applies to oneself, even with an `rbac.users.mfa_reset` override (ADR-006 §5). Other rules: no self-administration; only a Super Admin acts on or grants Super Admin; the delegation ceiling applies to granting **and** removing; last-Super-Admin protection takes `SELECT … FOR UPDATE` row locks. | ADR-007 §4. |
| D22.8 | **Audit:** a new append-only `admin_audit_logs` table; a trigger rejects UPDATE and DELETE. It stores before/after values with keys matching password, secret, token, hash, code or cipher redacted, plus the request ID, a keyed hash of the IP and the user agent. Refusals of signed-in staff are audited (`access.denied`). | ADR-007 §6. The website's `audit_log` is untouched. |
| D22.9 | **No partial unique indexes.** Rules such as "one active assignment per role" are enforced in code inside transactions. CHECK constraints and the trigger are hand-written in the migration. | A later `prisma migrate diff` would drop partial indexes it cannot model. |
| D22.10 | **Node ≥ 24.7 for `apps/api`** (`crypto.argon2` is built in, so no native addon). | The VPS Node version is unverified (RISK-T13). |
| D22.11 | **Tests use PGlite** (in-memory PostgreSQL over the wire protocol) with all migrations applied. They never touch a shared database. | PGlite runs one session, so true concurrency tests (`FOR UPDATE` races) need real PostgreSQL in CI (RISK-T14). |
| D22.12 | **admin-web BFF:** the access token, refresh token and MFA challenge are held in `__Host-` cookies (HttpOnly, Secure, SameSite=Strict). `proxy.ts` rotates the refresh token when the access cookie has expired. Server Actions use Next.js's built-in Origin check. **No separate CSRF token** yet: ADR-006 §4 asks for one in addition to SameSite=Strict and Origin. | Recorded as a gap (RISK-S13). |
| D22.13 | **Step-up re-authentication for high-risk actions** (ADR-006 §3) is **not built yet**. Today the critical RBAC actions are Super-Admin-only and need an MFA-verified session at most 12 h old. | Planned with the first financial actions (refunds, Phase 5). RISK-S13. |

**How D22 was applied within D18 and P1-C7:**

- The root schema gains an appended section only; `git diff` shows additions only.
- The new migration contains no DROP and no ALTER of an existing table. It is applied only to the local PGlite test database.
- `apps/api` dev dependencies were added nested under `apps/api/node_modules`: `@electric-sql/pglite` 0.6.3, `@electric-sql/pglite-socket` 0.3.4, `@types/node` 24.19.5. **No existing lockfile entry changed version.**
- admin-web gained no dependency.
- Customer web and mobile are unchanged.

## 8. Event catalogue and CMS (founder, 2026-12-21)

| ID | Decision | Applied in | Notes |
|---|---|---|---|
| **D23** | **Build the event catalogue and CMS** (founder instruction "Phase 5 — Event Catalogue and CMS"). The founder's four answers (2026-12-21) were: (1) register the plan's and the prompt's permission keys (`events.read`, `events.create`, `events.update`, `events.publish`, `events.archive`, `tickets.manage`, `catalogue.manage`, `media.upload`, `cms.read`, `cms.manage`, `cms.publish`), with **no grants** for any role except Super Admin, and extend the draft matrix as a proposal only; (2) the lifecycle is DRAFT → IN_REVIEW → PUBLISHED ⇄ UNPUBLISHED → ARCHIVED, with status history and reasons, and postponed, cancelled and completed are left to the booking phase; (3) a storage port with a local development driver, production refusing to start until S3 is configured (D15), and video as links only; (4) a read-only public API for published content. **No booking or payment processing.** | `prisma/schema.prisma` (appended section), `prisma/migrations/20261221090000_catalogue_cms/`, `apps/api/src/modules/{catalogue,events,media,cms}/`, `apps/api/src/infrastructure/storage/`, `apps/admin-web/**`, `docs/architecture/CATALOGUE_CMS_API.md`, `docs/architecture/RBAC_DRAFT_ROLE_MATRIX.md`; branch `release-1/phase-5-catalogue-cms` | The marketplace `events` and `media_assets` tables and their code are untouched. |

**Engineering choices made under D23** (reversible unless noted; flagged for founder review):

| # | Choice | Why |
|---|---|---|
| D23.1 | **New tables have their own names:** `catalogue_events` (not `events`), `media_files` (not `media_assets`), `event_categories`, `event_tags`, `cities`, `venues`, `cms_pages`, `banners`, `faqs`, `testimonials`. Pages, policies and blog posts share `cms_pages`, told apart by `kind` (PAGE, POLICY, BLOG_POST), and `(kind, slug)` is unique. | The marketplace already owns `events` and `media_assets`. The founder required no conflict with them. |
| D23.2 | **Ticket types live in the events module for now** (`ticket_types`: kind, base price in paise as BIGINT, INR only, quantity, order limits, sales window). The tickets module takes over inventory, holds and issued tickets with booking. | Avoids an events↔tickets dependency cycle (ADR-004). The pricing foundation is only a base price: no fees, GST, discounts or inventory counters yet. |
| D23.3 | **Publishing rules (checked on publish):** a description of at least 50 characters, a venue, a cover image, a start in the future, at least one active ticket type, total active ticket quantity within capacity, and ticket sales ending by the event's end. CMS pages need a body, and testimonials need recorded consent. | These are data-completeness checks, not business limits. **Need founder confirmation** of the 50-character minimum. |
| D23.4 | **Editing live content needs the publish permission.** An edit to a PUBLISHED event needs `events.update` and `events.publish`; an edit to published CMS content needs `cms.manage` and `cms.publish`. Ticket changes on a live event need `tickets.manage` only, and the event must keep at least one active ticket type. | Without it, an editor could change what the public sees without a publisher. Prices are audited separately (`event.ticket_price_changed`). |
| D23.5 | **Optimistic concurrency.** Events and CMS rows carry a `version`, and every write sends the version it edited. A stale write gets 409 `CONFLICT` with detail `STALE_VERSION`. | Two staff editing the same event must not overwrite each other silently. |
| D23.6 | **Scope on creation:** creating an event in, or moving one to, a city outside the caller's scope returns **403** (detail `OUT_OF_SCOPE`), because the caller named the city. Reading or changing an existing out-of-scope event still returns **404** (ADR-007). A venue's city cannot change; create a new venue instead. | Avoids an event silently leaving its manager's scope, and a catalogue module reading the events table (ADR-004). |
| D23.7 | **Media:** raw-body upload (`POST /api/v1/admin/media`, the only route exempt from the JSON-only rule). The real type is read from the bytes (JPEG, PNG or WebP only; SVG and GIF refused), at most 12,000 px a side and 50 megapixels, and at most `MEDIA_MAX_BYTES` (default 5 MiB). Files are served at `/api/v1/public/media/:id` with an immutable cache and `nosniff`. Production refuses `MEDIA_STORAGE=local`. | Answer (3). RISK-S14, RISK-T16. admin-web shows images through its own session-checked route, so its CSP stays `img-src 'self'`. |
| D23.8 | **`@RequireAnyPermission()`** (any-of) is used only for reading reference data that several roles need: cities, categories, tags, venues (`events.read` or `catalogue.manage`) and the media library (`media.upload`, `events.update` or `cms.manage`). Every write names exactly one permission, and a route may not combine the two decorators (architecture test). | The event form needs the reference lists without granting catalogue management. |
| D23.9 | **Text, not HTML.** Descriptions and CMS bodies are stored as plain text or Markdown, and banner links accept only site paths or `https://`. | Gap analysis row 24. Rendering is the customer website's job (RISK-S16). |
| D23.10 | **Search uses `contains`** (ILIKE) on title, summary, slug and tag name; full-text search is a follow-up. | Enough at foundation volumes. RISK-SC02. |
| D23.11 | **Technical bounds, not business limits:** an event lasts at most 31 days; a ticket price is at most 999,999,999,999 paise; at most 50 schedule items, 30 gallery items and 20 tags per event. | Guards against typos and abuse only. None is a financial limit; change on request. |
| D23.12 | **CHECK constraints in the migration** enforce slug format, valid statuses and kinds, time order, PIN format, coordinates (both or neither), positive capacity, prices ≥ 0 (complimentary = 0), INR only, `published_at` when published, and testimonial consent when published. | The database refuses bad data even if a future code path forgets a check. |
| D23.13 | **Every write is audited** with before and after values (`event.created`, `event.publish`, `venue.updated`, `media.uploaded`, `cms_page.publish`, …). Events also keep their own `event_status_history` with reasons. | ADR-007 §6. |

**How D23 was applied within D18 and P1-C7:**

- The root schema gains an appended section only; existing models are unchanged (320 lines added, 0 removed).
- The new migration contains no DROP and no ALTER of an existing table. It was applied only to local PGlite test databases.
- No dependency was added to `apps/api`, admin-web or the root lockfile.
- Customer web and mobile are unchanged.

## 9. Enquiries, CRM and event operations (founder, 2026-12-21)

| ID | Decision | Applied in | Notes |
|---|---|---|---|
| **D24** | **Build enquiry management, the CRM and managed-event operations** (founder instruction "Phase 6 — Enquiries, CRM and Event Operations"). The founder's four answers (2026-12-21) were: (1) **reuse `event_enquiries` as the intake**: website and staff-created enquiries share it, new CRM data goes in new tables, and no column or constraint of it changes; (2) **enquiry → lead → project**: pipeline stages NEW, CONTACTED, QUALIFIED, PROPOSAL, NEGOTIATION, WON and LOST, duplicate customers detected by e-mail or phone, and a won lead becomes a managed-event project; (3) **register the keys with no grants**: 16 keys with the new ASSIGNED_LEAD scope and OWNED_RECORD, only Super Admin holds them, and the role matrix is extended as a proposal only; (4) **quote only, recorded by staff**: line items in paise, a tax rate in basis points per line, server-computed totals, a validity date and numbered revisions; staff record sent, accepted and rejected; no customer link, discount approval or payment; budgets and expenses are records only. **No payment processing.** | `prisma/schema.prisma` (appended section plus one relation line on `EventEnquiry`), `prisma/migrations/20261222090000_crm_operations/`, `apps/api/src/modules/{enquiries,crm,operations}/`, `apps/admin-web/**`, `docs/architecture/CRM_OPERATIONS_API.md`, `docs/architecture/RBAC_DRAFT_ROLE_MATRIX.md`; branch `release-1/phase-6-crm-operations` | The website's enquiry form and route, and the legacy admin's enquiry screen, are untouched and keep working. |

**Engineering choices made under D24** (reversible unless noted; flagged for founder review):

| # | Choice | Why |
|---|---|---|
| D24.1 | **Triage data lives beside the enquiry.** `enquiry_crm` (one row per enquiry, created on first write) holds priority, source, source detail, assignee, the linked lead and a `version`. A website enquiry without a row reads as source WEBSITE, priority MEDIUM, unassigned. Staff-created enquiries go into `event_enquiries` with an `LPE-…` reference and the same idempotency hash format the website uses, so both kinds appear in both admin screens. | Answer (1): the website's table and code are not changed. Staff must enter an e-mail, phone and consent because the website's columns require them (RISK-T19). |
| D24.2 | **After conversion, the lead drives the enquiry's status.** The lead's stage is mirrored into `event_enquiries.status` in the same transaction (NEW, CONTACTED, QUALIFIED → QUALIFIED; PROPOSAL → PROPOSAL_SENT; NEGOTIATION → NEGOTIATION; WON → CONFIRMED; LOST → LOST), and an `enquiry_activity` row is written with the staff member's e-mail, as the legacy admin does. Manual changes are refused (409 `FOLLOWS_LEAD`) except ARCHIVED. Status changes lock the row (`FOR UPDATE`) and compare `fromStatus`, because the legacy admin writes the same column. | One source of truth, and the website's existing activity trail stays complete. The legacy admin can still bypass the rule (RISK-S19). |
| D24.3 | **Conversion starts the lead at QUALIFIED**, keeps the enquiry's assignee and creates the customer from the enquiry's details unless an existing profile is chosen. Open stages move freely, LOST needs a reason and can reopen to an open stage, and WON is final. Every move is kept in `crm_lead_stage_history`. | An enquiry worth converting has already been qualified. |
| D24.4 | **Duplicate detection** compares lower-cased e-mails and E.164 phones (a bare 10-digit Indian mobile number gets +91). A match returns 409 with detail `POSSIBLE_DUPLICATE` (the caller can see the match) or `POSSIBLE_DUPLICATE_HIDDEN` (the caller cannot see it, so only the count is shown), unless the caller confirms with `allowDuplicate`. A merge moves leads, interactions and notes to the kept profile and marks the other MERGED; nothing is deleted. | Answer (2). A sales executive must never see another executive's customer through the duplicate check. |
| D24.5 | **A new scope type, ASSIGNED_LEAD.** It covers what is assigned to the caller: enquiries assigned to them, leads assigned to them, customers with such a lead, and proposals on such leads. OWNED_RECORD covers what the caller created or owns (leads they created, profiles they own, follow-ups assigned to them, projects they manage or belong to). Out-of-scope records answer 404. | The prompt's rule: "sales executives can access only permitted leads and customer records". |
| D24.6 | **Proposals:** numbered per lead; items in paise with tax in basis points, rounded half-up per line; totals computed by the server and checked by the database. Sending needs items and a `validUntil` of today or later, snapshots a revision and moves a NEW, CONTACTED or QUALIFIED lead to PROPOSAL. Revising reopens the same proposal as a new DRAFT revision. Accept and reject are recorded by staff with an optional note. | Answer (4). No customer link, discount approval or payment. |
| D24.7 | **Projects:** one per won lead (unique), PLANNING → CONFIRMED → IN_PROGRESS → COMPLETED, CANCELLED with a reason. Work (tasks, run-sheet entries, incidents) goes only to the manager or a team member. A task's assignee may update its status with `operations.read`. | Keeps work inside the team that can see the project. |
| D24.8 | **Budgets and expenses are records only.** Budget categories are the requirement categories. Expenses are never future-dated, are allowed after completion, and are voided with a reason rather than deleted. | Answer (4) and "do not implement payment processing". |
| D24.9 | **Notes, follow-ups and files are shared across records.** Notes (append-only) go on enquiries, leads, customers and projects; follow-ups on enquiries and leads; files on enquiries, leads and projects. Each record type registers its own read and write check, so access follows the record. Files are PDF, JPEG, PNG or WebP, identified from the bytes, stored under `crm/YYYY/MM/`, never public, and always downloaded as attachments. | One implementation of the prompt's notes, attachments and follow-up requirements. RISK-S18. |
| D24.10 | **Module direction: enquiries → crm ← operations.** The crm module owns the record registry and an in-transaction "lead stage changed" hook. The enquiries module registers its mirror on that hook; operations reads won leads through the crm module's index. crm never reads enquiry or project tables. | ADR-004: modules talk only through `index.ts`, with no cycles. |
| D24.11 | **CHECK constraints in the migration** enforce every status and kind, assignee and assigned-at pairing, a customer having an e-mail or phone, E.164 phones, company names for companies, lost and won fields, guests > 0, amounts ≥ 0, `total = subtotal + tax`, tax rates 0–10000 bp, completion timestamps matching their status, time order, void reasons, incident resolutions, file types, sizes and SHA-256 format. | The database refuses bad data even if a future code path forgets a check. |
| D24.12 | **Every write is audited** (for example `enquiry.converted`, `lead.stage_changed`, `customer.merged_in`, `proposal.sent`, `project.task_added`, `project.expense_voided`). The activity routes return the audit trail with each actor's name. | ADR-007 §6 and the prompt's "activity history" and "staff activity history". |
| D24.13 | **Technical bounds, not business limits:** amounts up to 999,999,999,999 paise, up to 100 proposal items, guests up to 100,000, and text lengths. | Guards against typos and abuse only. None is a financial limit. |

**How D24 was applied within D18 and P1-C7:**

- The root schema gains an appended section and one relation line on `EventEnquiry` (441 lines added, 0 removed). No column of an existing table changes.
- The new migration contains no DROP and no ALTER of an existing table's columns. It adds foreign keys from the new tables only. It was applied only to local PGlite test databases.
- No dependency was added to `apps/api`, admin-web or the root lockfile.
- Customer web and mobile are unchanged.

## 10. Ticket bookings, holds and the fake payment gateway (founder, 2026-12-21)

| ID | Decision | Applied in | Notes |
|---|---|---|---|
| **D25** | **Build bookings and seat holds with a fake payment gateway; no real gateway yet** (founder instruction "start booking and holds with the fake provider", after the Phase 7 prompt "Booking and payment implementation" was found blocked: D6 gateway, D11 fees, GST and refunds with CA review, and the booking limits were all undecided). The founder's four answers (2026-12-21) were: (1) **holds last 10 minutes**, configurable (`BOOKING_HOLD_MINUTES`); (2) **per-order limits only**: each ticket type's min and max per order, at most 20 tickets per booking, one open booking per buyer per event, no lifetime cap per customer; (3) **guest public API plus staff**: buyers book with name, e-mail and phone (Idempotency-Key, rate limits), staff book on a buyer's behalf, and bookings link to customer accounts later (D8); (4) **base prices and a fake gateway**: totals are base ticket prices, fee and GST are recorded as zero and marked provisional, a `PaymentProvider` port with a fake provider only (orders, a signed fake webhook, an idempotent event ledger, the order state machine), **no Razorpay code and no refunds**. | `prisma/schema.prisma` (appended section plus two counter columns on `TicketType`), `prisma/migrations/20261223090000_booking_holds_payments/`, `apps/api/src/modules/{bookings,payments}/`, `apps/api/src/modules/events/ticket-inventory.service.ts`, `apps/admin-web/**`, `docs/architecture/BOOKINGS_PAYMENTS_API.md`, `docs/architecture/RBAC_DRAFT_ROLE_MATRIX.md`; branch `release-1/phase-7-booking-holds` | **D6 and D11 stay open.** Production refuses to start with the fake gateway, so nothing here can take real money. The real gateway, fees, GST, refunds, ticket issuance and buyer e-mails are later work, each needing its own approval. |

**Engineering choices made under D25** (reversible unless noted; flagged for founder review):

| # | Choice | Why |
|---|---|---|
| D25.1 | **Seat counters live on `ticket_types`** (`held_count`, `sold_count`) under `CHECK (held + sold <= capacity)`. Every hold, release, sale and return is one conditional `UPDATE` in the booking's transaction, in ticket-type ID order. A capacity edit below held + sold is refused. The events module owns this (`TicketInventoryService`) because it owns ticket types (D23.2). | ADR-009: the database itself refuses to oversell, at READ COMMITTED, without long locks. |
| D25.2 | **Booking states:** PENDING_PAYMENT → CONFIRMED on a captured payment; PENDING_PAYMENT → PAYMENT_FAILED on a failed one (the hold stays, and the buyer may retry until it expires); awaiting → EXPIRED when the hold runs out; awaiting → CANCELLED by the buyer or staff. A capture after expiry confirms the booking if seats are still free, or moves it to PAID_UNFULFILLABLE and opens a refund issue. Every change is kept in `ticket_order_status_history` and audited. | The prompt's lifecycle, with RISK-BKG03 handled explicitly. |
| D25.3 | **Limits** are the ticket type's `min_per_order` and `max_per_order`, 20 tickets per booking, and one open booking per buyer per event, matched by lower-cased e-mail **or** E.164 phone. The last is two partial unique indexes, so it holds under races too. A buyer whose hold has run out may book again at once (their overdue hold is expired first). | Answer (2). |
| D25.4 | **Pricing is server-side, from the ticket type at booking time**, snapshotted on each line. `fee_minor` and `tax_minor` are 0 and `pricing_provisional` is true on every booking until D11. A free booking (complimentary tickets) is confirmed at once with no payment. Complimentary tickets need `bookings.manage` and are refused on the website. | Answer (4), and "never trust the frontend". |
| D25.5 | **Idempotency:** the website needs an `Idempotency-Key` header and the staff form sends a per-form key. The key is stored only as SHA-256 over channel, caller and key, together with a hash of the normalised request. The same key and request returns the same booking (and the same checkout); the same key with another request is 409 `IDEMPOTENCY_KEY_REUSED`. | The prompt's "duplicate bookings" and a double-clicked pay button. |
| D25.6 | **Guest access** uses the booking reference (`LPB-` plus 8 Crockford characters) and an access token returned at creation: an HMAC of the order ID under a key derived from `STAFF_AUTH_SECRET`. It is never stored, and it is checked in constant time. A wrong token answers 404, like an unknown reference. | No customer accounts yet (D8). Nothing guessable gives access. |
| D25.7 | **Webhook-authoritative payments.** The webhook route keeps the exact raw body, and the signature (HMAC-SHA256) is checked before anything is parsed or stored. Verified events are stored once (UNIQUE provider + event ID) and applied in the same transaction as the order change, locking the payment row and then the order row. A duplicate is acknowledged and changes nothing; an event that failed to apply is retried by the gateway's redelivery. Payloads are reduced to IDs, amounts, status and error codes: no card, account or contact data is stored. | ADR-008, RISK-PAY01, RISK-PAY02. |
| D25.8 | **Dependency direction: bookings → payments.** The payments module never imports bookings. Bookings register what a captured or failed payment does to an order (`PaymentOutcomes`), and payments call it inside the event's transaction. | ADR-004: no cycles. |
| D25.9 | **Reconciliation** asks the gateway about every gateway order still awaiting payment and applies payments it never heard about, through the same path as a webhook (event ID `recon:<payment>:<status>`). Amount or currency mismatches, captures on closed or expired orders, and unknown gateway orders become `reconciliation_issues` (deduplicated). Staff with `payments.reconcile` resolve them with a written resolution. Refunds are recorded by hand until D11. | RISK-T03, RISK-PAY05. |
| D25.10 | **Hold expiry** runs three ways: a periodic sweep inside the API (`BOOKING_SWEEP_INTERVAL_SECONDS`, default 60 s, 0 = off), lazily on every read of an overdue booking, and on demand from the admin panel. No Redis. | RISK-BKG02. |
| D25.11 | **Permissions:** `bookings.read`, `bookings.create` (normal), `bookings.manage` (high) by event (GLOBAL, CITY, EVENT); `payments.read` (high) and `payments.reconcile` (critical), GLOBAL only. No grants exist except Super Admin; the role matrix is extended as a proposal only. Booking pages show payments only to holders of `payments.read`. | D9, and the prompt's "Finance Manager boundaries". |
| D25.12 | **The fake gateway** keeps its orders in memory and signs with `PAYMENT_FAKE_WEBHOOK_SECRET` (a per-process secret if unset). A development-only route stands in for the hosted checkout page; it is 404 in production and with any other provider. Production refuses `PAYMENT_PROVIDER=fake` at start-up. | Answer (4): test mode only, no production transactions. |
| D25.13 | **CHECK constraints in the migration** enforce every status, channel, the staff-channel pairing, the reference format, E.164 phones, lower-case e-mails, hash formats, 1–20 tickets, `total = subtotal + fee + tax`, INR only, timestamps matching their status, line totals, hold closure, history actors, payment amounts > 0 and captured-payment fields. | The database refuses bad data even if a future code path forgets a check. |

**How D25 was applied within D18 and P1-C7:**

- The root schema gains an appended section plus two columns with defaults on `TicketType` (`held_count`, `sold_count`). No existing column changes. The marketplace's own `bookings` table is untouched; the new tables are `ticket_orders`, `ticket_order_items`, `inventory_holds`, `ticket_order_status_history`, `payments`, `payment_attempts`, `payment_events` and `reconciliation_issues`.
- The new migration contains no DROP. Its only ALTERs of an existing table add the two counter columns and the inventory CHECK to `ticket_types` (a Phase 5 table on this track). It was applied only to local PGlite test databases.
- No dependency was added to `apps/api`, admin-web or the root lockfile.
- Customer web and mobile are unchanged.

## 11. Tickets and check-in (founder, 2026-12-21)

| ID | Decision | Applied in | Notes |
|---|---|---|---|
| **D26** | **Issue tickets with QR codes and check them in at the gate from staff phones** (Phase 8 prompt "Ticketing and check-in"). The founder's four answers (2026-12-21): (1) **devices (D10): staff phones, online**: the admin panel in the phone browser with the camera and manual entry, a live API check for every scan, no offline mode, paper fallback if the network fails; (2) **two small libraries**: a QR generator in the API and `jsqr` in admin-web, lockfile change approved; (3) **one ticket per seat, no transfer**: issued when the booking is confirmed, in the same transaction; a 128-bit-or-stronger token stored only as a hash, the QR holding only the token; the buyer's name on the ticket, no attendee names, no transfers; staff may reissue, which voids the old code; (4) **void only, gate opens 4 hours before**: cancelling voids the ticket with a reason, moves no money and does not return the seat to sale; check-in opens 4 hours before the start and closes at the end; a supervisor may undo a check-in with a reason. | `prisma/schema.prisma` (appended section), `prisma/migrations/20261224090000_tickets_checkin/`, `apps/api/src/modules/tickets/`, `apps/api/src/modules/bookings/` (issue and void calls), `apps/api/src/config/env.schema.ts` (`TICKET_QR_SECRET`), `apps/admin-web/**`, `docs/architecture/TICKETING_CHECKIN_API.md`, `docs/architecture/RBAC_DRAFT_ROLE_MATRIX.md`; branch `release-1/phase-8-ticketing-checkin` | No offline check-in, no transfers, no buyer e-mails (D7), no refunds (D11). Customer web and mobile unchanged: buyers reach their tickets through the booking-token API route, for the website owner to show. |

**Engineering choices made under D26** (reversible unless noted; flagged for founder review):

| # | Choice | Why |
|---|---|---|
| D26.1 | **The QR token is derived, not stored:** HMAC-SHA256(`TICKET_QR_SECRET`, ticket ID and token version), 256 bits, base64url. The database keeps only SHA-256 of the token (unique) and finds a scanned ticket by that hash. **Flagged:** answer (3) said "random token"; a derived token is equally unguessable without the secret and lets the buyer's booking link show the code again without storing it. The cost: anyone holding the secret **and** ticket IDs could compute codes, so the secret is production-required and held like `STAFF_AUTH_SECRET`, and changing it voids every issued code (RISK-QR06). A stored random token encrypted at rest is the alternative if the founder prefers it. | RISK-QR01 and RISK-S10; a stolen database copy yields no working codes. |
| D26.2 | **QR payload:** `LPT1.` plus the 43-character token, nothing else (no name, e-mail, event or booking). `LPT1` versions the format. | The prompt's "no customer information in QR codes". |
| D26.3 | **Ticket numbers** are the booking reference plus a two-digit seat (`LPB-XXXXXXXX-01`), unique and enforced by CHECK. They are printed for people, not secrets: typing one at the gate needs `checkin.scan` for that event, is rate-limited and is logged. | Manual entry when a phone screen will not scan. |
| D26.4 | **Single admission:** a conditional update `VALID → CHECKED_IN` plus a partial unique index (one live `ADMITTED` check-in per ticket). A lost race is re-read and logged as `DUPLICATE` (or `CANCELLED`). | RISK-QR02 and RISK-T02. |
| D26.5 | **Every scan is logged**, admitted or refused: `ADMITTED`, `DUPLICATE`, `CANCELLED`, `WRONG_EVENT`, `NOT_OPEN`, `CLOSED` or `INVALID`, with the staff member, the method (scan or typed) and the time. A ticket for another event is logged and answered **without** its details, because the scanner may have no scope there. | The prompt's attendance records and check-in logs; RISK-QR03. |
| D26.6 | **Gate window:** from 4 hours before the start until the end, by the server's clock. An event that is not `PUBLISHED` counts as closed. | Answer (4). |
| D26.7 | **Cancellation voids only.** The ticket becomes `CANCELLED` with a reason and never admits again; no refund and no seat release. Cancelling a free (complimentary) booking cancels its tickets in the same transaction and is refused with `TICKETS_USED` once any ticket has been used. Paid bookings still cannot be cancelled until refunds exist. | Answer (4) and D11. |
| D26.8 | **Reissue** bumps the token version, which changes the token and voids the old code at once. It needs `tickets.cancel` and a reason. | Answer (3); a lost or shared code. |
| D26.9 | **Undo** puts a ticket back to `VALID` and marks the admission undone (who, when, why); it needs `checkin.undo` (high) and is audited. | Answer (4). |
| D26.10 | **Permissions:** `tickets.read`, `checkin.scan`, `checkin.read` (normal); `tickets.qr.view`, `tickets.cancel`, `checkin.undo` (high); all scoped by the ticket's event (GLOBAL, CITY, EVENT). Showing a QR code is its own key, separate from reading tickets, and every view is audited. No grants exist except Super Admin; the role matrix is extended as a proposal only. The Phase 2 placeholder key `tickets.check_in` in admin-web navigation was replaced by `checkin.scan`. | D9 and the prompt's "unauthorized event access". |
| D26.11 | **Dependency direction: bookings → tickets → events.** The tickets module never imports bookings; bookings call `issueForOrder` and `voidForOrder` inside their own transactions. | ADR-004: no cycles. |
| D26.12 | **Libraries:** `qrcode-generator@2.0.4` (MIT, no dependencies) in apps/api, used **instead of `qrcode`**, which was named when the founder was asked but pulls in `pngjs`, `yargs` and `dijkstrajs`; and `jsqr@1.4.0` (Apache-2.0, no dependencies) in admin-web. The QR is rendered as one SVG path with no styles or scripts. | Answer (2), with the smallest dependency footprint. |
| D26.13 | **Camera:** admin-web's `Permissions-Policy` changes from `camera=()` to `camera=(self)`; frames stay refused. Codes are decoded in the browser and only the text is sent. | ADR-003 and C5. |

**How D26 was applied within D18 and P1-C7:**

- The root schema gains an appended section (`Ticket`, `CheckIn`). No existing model or column changes.
- The new migration contains no DROP and no ALTER of an existing table. Its foreign keys point to `ticket_orders`, `catalogue_events` and `ticket_types` (tables on this track). It was applied only to local PGlite test databases.
- Dependencies: `qrcode-generator` (apps/api) and `jsqr` (admin-web), as approved. The lockfile also re-records apps/api's `engines.node` as `>=24.7.0`, which was already in its `package.json` since D22.10.
- The RBAC registry sync now runs in one transaction with a 60-second limit, up from Prisma's 5-second default. It makes one round trip per key, and the growing registry exceeded the default under load.
- Customer web and mobile are unchanged.

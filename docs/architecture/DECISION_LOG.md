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
| D6 | Payment gateway: final integration decision | **Phase 5 entry gate** | Preliminary Razorpay onboarding may begin now, **with no application integration**. |
| D8 | Customer authentication methods | **Phase 2 entry gate** | None. Phase 1 builds only auth placeholders. |
| D9 | Staff roles, permissions and limits | **Phase 2 entry gate** | The architecture supports RBAC from the start (ADR-007); no grants are seeded in Phase 1. |
| D10 | Check-in device strategy | **Phase 6 entry gate** | — |
| D11 | Fees, GST and refund policy | **Phase 5 entry gate**, and **CA review must be complete before any payment implementation** | — |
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


# Release 1 — Execution Plan

**Prepared:** 2026-12-18 · Release 1, Phase 0 · **Revised:** 2026-12-18 with founder decisions D1–D5 and D14 (`DECISION_LOG.md`); again on 2026-12-18 for D18–D19 (track ownership, `OWNERSHIP_AND_CLEANUP_AUDIT.md`).

**Status:** Phase 0 = **PASS WITH ACCEPTED RISKS** (founder, 2026-12-18). **G1 satisfied** (2026-12-18): D1–D17 are decided or deferred (`DECISION_LOG.md` §3). **Phase 1 is in progress, Milestone 1.1 only.** Each later milestone is approval-gated.

**Track scope (D18–D19, 2026-12-18):** this plan's engineering track covers **Admin Panel and Backend API only** (`apps/admin-web`, `apps/api`, `apps/worker`, their packages and infrastructure). The customer web and mobile apps belong to the other developer's track and are not modified here. Ownership boundaries are in `OWNERSHIP_AND_CLEANUP_AUDIT.md` §5. Each phase has its own branch (`release-1/phase-N-<topic>`). Nothing is pushed to `launching-soon`.

**Inputs:**
- `REPOSITORY_AUDIT.md`
- `RELEASE_1_GAP_ANALYSIS.md`
- `RISK_REGISTER.md`
- `ADR/`
- PRD v2.0, TRD v1.0 and the R1 Milestones: `docs/PRD.md`, `docs/TRD.md`, `docs/RELEASE_1_MILESTONES.md` (renamed by D17, 2026-12-18)

## 1. Recommendation summary

1. **Baseline (D1, decided).** **`launching-soon` is the Release 1 development branch.**
   - Its commit is verified as `38a298f3f88c2939cd3136e7113cb58a51c4bd3d`; `git ls-remote` and the local `origin/launching-soon` agree (2026-12-18).
   - The local working copy is still on `development` (`b6cbf97`) with this untracked `docs/` folder, so it is **not clean**. Switching to `launching-soon` and committing the Phase 0 docs is the first Phase 1 step (§8), and it needs approval.
   - **Nothing is merged into `main` or pushed without founder approval.**
   - **Refined by D19 (2026-12-18):** `launching-soon` is the R1 **base** and is never pushed to. Each phase's work goes on its own branch (`release-1/phase-N-<topic>`), which is pushed only after the founder approves.
2. **Scope (D2, decided).** The vendor-marketplace code is **retained and isolated**: nothing is deleted or renamed, it is switched off in R1 surfaces by feature flags, and its foundations are reused (ADR-011).
   - R1 scope is customer web, mobile, event management, bookings, payments, tickets, check-in, admin, CRM and RBAC.
   - **WhatsApp is excluded from R1** (C3) unless a revised scope approves it.
3. **Architecture (D3 + D4, decided).** NestJS + TypeScript modular monolith with **npm workspaces + Turborepo**. No microservices. Migrate incrementally (strangler), with no big-bang rewrite. Existing functionality stays operational until its replacement is tested and approved.

   ```text
   apps/customer-web (Next.js, moved from the root) ─┐
   apps/mobile (existing Expo app) ──────────────────┼─ HTTPS ─► apps/api (NestJS modular monolith) ─► PostgreSQL (Prisma, packages/db)
   apps/admin-web (new Next.js, own origin) ─────────┘                 │                      ─► Redis/BullMQ ─► apps/worker
                                                                       └──────────────────────────► S3-compatible storage + CDN
   ```

   This covers ADR-001 to ADR-010. The legacy marketplace `/api/v1` stays on the customer-web host behind `FEATURE_MARKETPLACE` (off in production). The R1 `/api/v1` is served by `apps/api` on its own host.
4. **Hosting (D5, decided).** The decided items:
   - Retain the Ubuntu VPS + nginx (systemd per service).
   - Retain PostgreSQL + Prisma. Add Redis + BullMQ.
   - S3-compatible storage: evaluate Cloudflare R2 vs AWS S3.
   - GitHub Actions. Separate staging and production.

   The production database migration state is **verified, never assumed**. No destructive production DB change happens without explicit approval and a verified backup (ADR-010).
4a. **Production outage (D14, read-only).** The 502 is diagnosed from outside in `INCIDENT_502_DIAGNOSIS.md`. The fix is proposed there with a rollback plan and **is not executed until approved**.
5. **Order of work.** Follow the Milestones order strictly: foundation → RBAC → shells → catalogue → commerce → check-in → CRM → operations → notifications → reports → QA → launch. Overlap only where §3 shows a dependency is cleared, and only with founder approval.

## 2. Principles carried into every phase

- **Preserve what is sound.** Keep the website, services pages, enquiry intake, identity flows, the mobile shell, shared packages and the conventions in ADR-005. No wholesale rewrite.
- **Preserve the marketplace (D2).** Never delete or rename marketplace tables, migrations, APIs, screens or data. Isolate them with flags. Changes to shared tables are additive only. Marketplace tests keep passing in CI.
- **Replace, then retire (D3).** Every legacy capability keeps working until its replacement passes tests and the founder approves the switch. Retirement means disabling behind a flag first; deletion is a later, separately approved PR.
- **No push, merge or deploy without approval**, and no production change outside an approved change plan with a rollback.
- **Correctness first.** RBAC, payments, inventory and check-in correctness are never traded for schedule. Their tests are phase exit gates.
- **Reviewed migrations only.** They are additive and backward-compatible, applied as a separate approved release step after a backup.
- **Ask, don't guess.** No invented content, credentials, legal text or provider responses.
- **Phase reports.** Each phase ends with a report: changed files, commands and their results, migration and security impact, known issues, and a PASS, PASS WITH ACCEPTED RISKS or BLOCKED verdict. Then a stop for approval.

## 3. Phase plan

**How to read the estimates:**
- Estimates are **engineer-weeks (ew)** of focused work. They are judgement-based ranges from this audit, not measurements.
- They assume the decisions in §6 are made on time, the providers in §7 are available, and the team is experienced with TypeScript, Next.js, NestJS and Expo, with AI assistance and human review.
- They exclude store-review waiting time and legal turnaround.

### Phase 0 — Repository audit and discovery *(this phase)*

| Item | Detail |
|---|---|
| Deliverables | `REPOSITORY_AUDIT.md`, `RELEASE_1_GAP_ANALYSIS.md`, `ADR/` (11), this plan, `RISK_REGISTER.md` |
| Exit gate | **Met:** PASS WITH ACCEPTED RISKS, with D1–D5 and D14 decided (founder, 2026-12-18). Follow-up deliverables: `DECISION_LOG.md` and `INCIDENT_502_DIAGNOSIS.md`. |

### Phase 1 — Engineering foundation · **4–6 ew** (revised from 3–5)

**Progress (2026-12-18):**

| Milestone | Status |
|---|---|
| 1.1 Repository and monorepo foundation | **Done; committed and pushed to `release-1/phase-1-foundation` (`fe817d8`).** D17 renames; npm workspaces (4 platform-neutral packages) + Turborepo 2.11.17; generated files untracked. Retained under D18, founder to confirm (P1-C8). See `MONOREPO_MIGRATION_MAP.md` and `docs/WORKSPACES.md`. |
| 1.1a Ownership audit and cleanup (D18) | **Done locally, awaiting founder review.** The unapproved, uncommitted Milestone 1.2 (website moved to `apps/customer-web` + marketplace flag code) was backed up outside the repository and restored. Website and mobile are identical to `38a298f`; `npm run verify` 8/8. See `OWNERSHIP_AND_CLEANUP_AUDIT.md`. |
| 1.2 Customer web migration | **Withdrawn from this track** (D18). Moving the website, and the D2 flags in customer web and mobile, belong to the Customer/Mobile track if scheduled (P1-C3, P1-C4). |
| 1.3 `apps/admin-web` shell | **Done locally, awaiting founder review** (founder "Phase 2 — Admin Panel Foundation", D20). Next.js 16 shell with layout, 16 permission-ready navigation groups, states, protected-route architecture and API client, with **no admin features, no real auth and no RBAC**. Branch `release-1/phase-2-admin-foundation`; not pushed. See `apps/admin-web/README.md`. |
| 1.4 `apps/api` NestJS skeleton | **Done locally, awaiting founder review** (founder "Phase 3 — NestJS Backend Foundation", D21). Bootstrap, zod config, envelopes, validation, `/api/v1` versioning, pino + correlation IDs, Helmet, CORS, rate limiting, Swagger, health/readiness, read-only Prisma, graceful shutdown and 19 module boundaries, with **no business endpoints and no sessions**. Branch `release-1/phase-3-api-foundation`; not pushed. See `API_DEVELOPMENT_GUIDE.md` and `apps/api/README.md`. |
| 1.5 `apps/worker` skeleton | Not started; needs approval |
| 1.6 `packages/config` | Not started; needs approval |
| 1.7 `packages/db` | **Blocked by P1-C5** (database ownership) |
| 1.8 `infrastructure/` templates (api, worker, admin-web) | Not started; templates only, nothing deployed |
| 1.9 CI (GitHub Actions) | Not started; needs approval. Covers this track's workspaces plus shared security jobs; the website's checks only with the other track's agreement. |
| 1.10 Marketplace flags | **Moved to the Customer/Mobile track** (P1-C4) |
| 1.11 Historical banners on pre-PRD docs | `docs/architecture/*`: this track. `docs/launch/*`, `docs/mobile/*`: need the other track's agreement. |

The estimate is revised up by +1 ew for marketplace flag isolation and its regression tests, the incremental workspace steps, the R2 vs S3 evaluation and the production migration-state verification.

**Immediate R1 defects.** Each needs its own approval (gate G0, §3B):
- the production 502 (RISK-O01). Fix plan: `INCIDENT_502_DIAGNOSIS.md` §5.
- the `.gitignore` and secrets hygiene (RISK-S01)
- XFF trust (RISK-S04)

> **D18 (2026-12-18):** in the lists below, items that change the website or the mobile app are **not this track's work**: the website move, the mobile workspace step, the marketplace flags in customer web and mobile, the XFF fix and legacy-route retirement. Each waits for P1-C3, P1-C4 or P1-C6 (`DECISION_LOG.md` §4.2). `packages/db` waits for P1-C5.

**Repository and workspace:**
- Check out `launching-soon` locally (tracking `origin/launching-soon` @ `38a298f`) and confirm a clean tree.
- Commit the Phase 0 docs on a feature branch off `launching-soon`. Nothing is pushed or merged without approval.
- Branch protection on `launching-soon` and `main`.
- **npm workspaces + Turborepo**, incrementally (ADR-001 §2): root workspace → mobile + packages → website to `apps/customer-web` → api/worker → admin-web.
- **Marketplace isolation (ADR-011 §2):** the `FEATURE_MARKETPLACE` server flag and `EXPO_PUBLIC_FEATURE_MARKETPLACE` build flag, with flag-on and flag-off tests in CI.
- Untrack generated artefacts.
- One TypeScript major. Upgrade ESLint off the end-of-life line. Each version change is its own approved PR.

**Apps:**
- `apps/api` NestJS skeleton (ADR-004): config module with **zod env validation**, pino logging with request IDs, the TRD error envelope, a zod validation pipe, OpenAPI generation, `/health/live` and `/health/ready`, and a deny-by-default guard scaffold.
- `apps/worker` skeleton on BullMQ, with a dead-letter queue convention.
- `apps/admin-web` shell (noindex, own origin, auth placeholder).
- `packages/db` (Prisma moved; marketplace models kept, ideally in a separate schema file).
- **Production and staging migration-state verification**: a read-only `prisma migrate status`, run by or with the owner. This is a precondition for writing any R1 migration (D5, RISK-D04).
- **Object-storage evaluation, Cloudflare R2 vs AWS S3** (ADR-010 §4). Then an S3-API storage driver.

**Local development and operations:**
- Docker Compose (Postgres, Redis).
- GitHub Actions: lint, typecheck, unit, integration (service containers), build, audit, gitleaks.
- Sentry projects.
- systemd units and the nginx site config as templates in `infrastructure/`.
- Staging environment.
- Mark the pre-PRD docs historical. Access inventory (D7 owners).

**Exit gate (Milestones):** all apps build and CI is green, **including the marketplace tests with the flag on**. Also: the health endpoints are monitored on staging, and production runs under supervision.

**Exit gate for this track (D18, pending founder confirmation):**
- `admin-web`, `api` and `worker` build, lint, typecheck and test in CI.
- The website `build` still passes, with an unchanged lockfile for its dependencies.
- `api` `/health/live` and `/health/ready` pass locally against Docker Compose.

The marketplace-flag criteria (P1-C4) and the Expo spike (P1-C3) move to the Customer/Mobile track. The staging health-monitoring criterion needs a staging host (G0).

### Phase 2 — Identity, authentication and RBAC · **6–9 ew**

**Customer identity:**
- Port customer identity to `apps/api` `auth`/`users`.
- Access + rotating refresh tokens. Cookies + CSRF for the web apps' BFFs; SecureStore + refresh for mobile.
- Email OTP (+ phone OTP if D7/DLT is ready). Argon2id with rehash-on-login.
- Consent records.

**Staff identity:**
- Staff identity with invitations and **TOTP MFA**. The env admin is retired via `seed:super-admin`.

**RBAC:**
- RBAC schema, permission registry and seeds, the 10 role templates, overrides, scopes, delegation ceiling, last-Super-Admin guard, evaluator, guards and scope filters, permission preview.
- Session revocation on access change. Uniform audit writes.
- Admin-web screens: users, roles, permissions, assignments, overrides, preview, sessions, audit (basic).

**Exit gate (Milestones):** the RBAC matrix and direct API tests pass, covering every Milestones §5 case, positive and negative.

**Progress (2026-12-20, founder "Phase 4 — Staff Authentication and RBAC", D22):** the **staff half is built locally, awaiting founder review** on branch `release-1/phase-4-staff-auth-rbac` (not pushed).

- **Built:** staff identity with invitations, TOTP MFA and recovery codes; access and rotating refresh tokens; the RBAC schema, registry and the 10 templates (no grants); overrides, scopes, delegation ceiling, last-Super-Admin guard, evaluator, guards, scope filters and permission preview; session revocation on access change; the append-only audit trail; the admin-web screens for users, roles, grants, overrides, scopes, sessions, audit and own account security; and 22 end-to-end security tests on PGlite.
- **Open:** grants (D9, draft matrix in `RBAC_DRAFT_ROLE_MATRIX.md`); the email provider (D7); concurrency tests on real PostgreSQL (CI); step-up and the CSRF token (RISK-S13); the customer half (D8); deployment.

### Phase 3 — Design system and app shells · **2–4 ew**

- `@lp/brand` tokens extended for web (CSS variables) and native.
- Customer-web authenticated area shell.
- Admin-web navigation (permission-aware), tables, forms, confirmation and reason dialogs, masked fields.
- Mobile R1 navigation (Home, Explore events, Tickets, Account). Marketplace screens are retained but flagged off (ADR-011, D2).
- WCAG 2.2 AA baseline with axe in CI.
- Message catalogue for future Hindi.
- Nonce CSP on authenticated routes.

**Exit gate:** core journeys approved visually (screenshots and walkthrough).

### Phase 4 — CMS, taxonomy and event catalogue · **5–8 ew**

- Cities, categories, tags and formats (D12), venues (maps: D7).
- Events: CRUD, schedules with timezone, media on S3 + CDN, publication workflow and status history.
- `events.*` permissions with event and city scopes.
- CMS: pages, banners, FAQs, testimonials (real only), policies, blog.
- Customer-web SSR event list, search and detail pages with JSON-LD, sitemap and canonical URLs from config.
- Mobile browse and detail. Universal and App Links for events. UTM capture on the enquiry form.

**Exit gate (Milestones):** an admin-published event appears on web, Android and iOS.

### Phase 5 — Booking, inventory and payments · **8–12 ew**

- Ticket types and inventory with holds (ADR-009). Orders, attendees and coupons (basic).
- Checkout on web and mobile (hosted gateway, deep-link return).
- Razorpay provider + fake provider. Signed, idempotent webhook. Payment and order state machines.
- Ledger, reconciliation jobs, refunds with approval thresholds.
- QR ticket issuance (opaque tokens). Ticket wallet on web and mobile. Receipts.
- Booking and payment admin. Fee and tax settings (D11).
- Booking-confirmation email (needs the Phase 2 email provider).

**Exit gate (Milestones):** payment, concurrency and reconciliation tests pass, using the fake provider plus a Razorpay test-mode end-to-end run.

### Phase 6 — Check-in and attendee operations · **2–4 ew**

- Event-scoped check-in staff.
- Admin-web scanner (browser camera) and manual lookup.
- Atomic single-use check-in with duplicate rejection, audited undo, and device and staff records.
- RSVP and guest list basics, attendance list.
- Network contingency procedure (D10).

**Exit gate (Milestones):** controlled check-in UAT passes on the chosen staff devices.

### Phase 7 — Enquiries, CRM and proposals · **5–8 ew**

- Port the legacy enquiry intake and admin pipeline to the API, plus a mobile enquiry form.
- Lead sources and attribution, assignment (manual and round-robin), the pipeline including `ON_HOLD`, activities, follow-ups and reminders (`crm.followups`).
- Customers and companies with dedupe.
- Proposals reusing the quote arithmetic: scope, deliverables, assumptions, exclusions, milestones, tax, validity, revisions, accept or reject with evidence.
- Contracts and documents (private storage). The "assigned lead" scope is enforced.

**Exit gate (Milestones):** the lead-to-proposal workflow passes.

### Phase 8 — Event operations and finance foundations · **5–8 ew**

- Event project workspace, tasks and dependencies, run of show.
- Internal vendor records and assignment.
- Budget (estimated, committed, actual, paid), expenses with receipts and approval, incident log, closure checklist.
- GST invoice and receipt (D11, finance review). Profitability.

**Exit gate (Milestones):** a pilot event can be planned and closed.

### Phase 9 — Notifications, support and lifecycle · **4–6 ew**

- Email templates, retries and delivery logs.
- Push registration and delivery.
- SMS (OTP and critical) once DLT is live.
- **No WhatsApp in R1** (C3). The channel abstraction leaves room for it in R2.
- Event reminders and broadcasts. Preferences and suppression.
- Support desk (cases, assignment, SLA, escalation) plus customer support pages.
- Event reviews (basic) with moderation. Report and moderation foundation (SOC-09).

**Exit gate (Milestones):** the delivery, retry and failure cases pass.

### Phase 10 — Reports, audit and configuration · **3–5 ew**

- Dashboards (ANA-01..05) and booking, CRM and finance reports.
- Permission-gated exports with purpose capture and audit.
- Feature-flag admin, system settings, audit search.

**Exit gate (Milestones):** reports reconcile against the ledger, and export access is tested.

### Phase 11 — Integration, security and cross-platform QA · **3–5 ew**

- E2E tests (web and admin with Playwright) and mobile physical-device tests.
- Load tests (listing, checkout, scan) and concurrency re-runs.
- Accessibility audit. Security review with an external pen test (recommended).
- Backup restore drill and provider outage drills.

**Exit gate (Milestones):** no critical or high launch blocker.

### Phase 12 — UAT, pilot and production launch · **2–4 ew** + store review time

- UAT and store submissions (privacy labels, review credentials).
- Production deployment, monitoring, runbooks (payment outage, cancellation, DB restore, credential compromise, notification outage, rollback).
- Pilot event, rollback readiness.

**Exit gate (Milestones):** the founder authorises launch.

### Totals

| | Engineer-weeks |
|---|---|
| Phases 1–12 | **49–79 ew** (revised +1 ew in Phase 1 for D2/D4/D5) |
| 2 full-time engineers + part-time QA/design | ≈ **6–9 months** calendar (24–39 weeks) |
| 3 engineers | ≈ **4–6 months** calendar (16–26 weeks; parallelism is limited by the critical path in §5.2) |

- Overlap of Phases 7–8 with 5–6 and of 9 with 8 is possible after Phase 4, with approval, because the dependencies in §5 allow it.
- **The 2027-01-01 date in `docs/LAUNCH_PLAN.md` is not achievable for R1 scope** (RISK-D01).

## 3A. Technical prerequisites and testing requirements by phase

| Phase | Technical prerequisites | Testing required for the exit gate |
|---|---|---|
| 1 | D1–D5 and D14 decided ✅. **D6–D17 resolved or explicitly deferred (G1).** GitHub admin. SSH access. Staging host. Docker locally. | CI green (lint, typecheck, unit, build). **Marketplace regression suite green with the flag on; marketplace routes return 404 with the flag off.** Expo workspace spike: single React, doctor clean. Migration state recorded for each shared DB. Health checks on staging. A deploy and rollback rehearsal. |
| 2 | Email provider + DNS (OTP). Optional: SMS DLT. | Unit tests: the evaluator precedence table. Integration tests: auth flows, refresh reuse detection, MFA. **The RBAC role × permission × scope matrix as direct API tests, positive and negative** (every Milestones §5 case). A CI route-enumeration test (no undeclared endpoint). |
| 3 | Brand assets approved | Visual walkthrough and screenshots. axe checks on the core pages. Mobile on one iOS and one Android device. |
| 4 | S3 + CDN. Maps key. D12 formats. | API integration tests for the publication workflow and scope. SSR and SEO checks (metadata, sitemap, JSON-LD). E2E: an admin-published event visible on web and mobile. |
| 5 | Razorpay test keys + webhook secret. D11 (fees, GST, policy). | **Concurrency tests on real Postgres** (last-K tickets, expiry vs webhook, duplicate webhooks). Signature failure, amount mismatch, late capture, refund idempotency, reconciliation. A sandbox end-to-end run. Checkout E2E on web, and on a mobile device. |
| 6 | D10 devices | Parallel-scan duplicate test. A cross-event scope negative test. Controlled UAT at a mock gate. |
| 7 | — | Lead-to-proposal E2E. Assigned-lead scope negative tests. Proposal arithmetic unit tests. |
| 8 | Finance/CA input on invoices | Pilot-event walkthrough. Budget and profitability calculation tests. |
| 9 | Email, push (FCM/APNs) and SMS credentials | Delivery, retry, failure and dedupe tests. Push on physical devices. Preference and suppression tests. |
| 10 | — | Reports reconcile with the ledger (fixtures). Export permission positive and negative tests. Audit search. |
| 11 | Staging matching production | Full E2E, load (listing, checkout, scan), restore drill, security review and pen test, accessibility audit, device matrix. |
| 12 | Store accounts, legal approvals | UAT sign-off, store review, production smoke tests, rollback rehearsal. |

## 3B. Approval gates

**General rule.** Every gate needs **explicit written founder approval**. A gate is never passed by silence or by elapsed time. Each phase-exit report carries a PASS, PASS WITH ACCEPTED RISKS or BLOCKED verdict.

| Gate | When | What must be true | Who approves |
|---|---|---|---|
| **G0 — Production change** | Any production action: the 502 fix, nginx/systemd changes, `.env` changes, deploys, migrations | A written change plan with exact commands, a verification step and a rollback plan (e.g. `INCIDENT_502_DIAGNOSIS.md` §5–6). A verified backup is required before any DB change. | Founder |
| **G1 — Phase 1 entry** | Before any Phase 1 code change | Phase 0 accepted ✅ · D1–D5, D14 decided ✅ · **D6–D17 each decided or explicitly deferred** with a "needed-by" phase · founder's explicit "start Phase 1" · clean working tree on `launching-soon` | Founder · ✅ **Satisfied 2026-12-18** (Milestone 1.1 authorised) |
| G2 — Workspace restructure merge | Before merging each ADR-001 §2 step | Existing apps build. Marketplace tests are green with the flag on. Deploy path updated and rehearsed on staging. | Founder + reviewer |
| G3 — First shared-DB migration | Before the first R1 migration on staging or production | Migration state verified · additive only · reviewed SQL · backup + restore test | Founder |
| G4…G15 — Phase exits | End of each phase 1–12 | Exit gate (§3) and testing (§3A) met; phase report delivered | Founder |
| G-Legacy — Retire a legacy route | Before disabling any legacy Next.js handler | Replacement tested; client switched; rollback = re-enable the flag | Founder |
| G-Launch | Phase 12 | Milestones launch gate, D15 legal sign-off, restore drill, no open Critical or High risk without acceptance | Founder |

## 4. Risk-driven sequencing notes

- **Pending decisions block the start (RISK-D09).** Phase 1 cannot start until G1. To limit calendar loss, the external lead-time items below can be **started by the founder (account applications only) before G1**: they involve no engineering changes.
- **Marketplace regression (RISK-D08)** is highest during Phase 1's workspace moves. Each move is a separate PR, gated by G2.
- **Dual `/api/v1` namespaces (RISK-T11).** Separate them by hostname from the first day `apps/api` is deployed.

- **External lead-time items start in Phase 1, not when they are first needed:**
  - Razorpay onboarding
  - SMS DLT registration
  - email domain authentication
  - Apple and Google accounts
  - legal policy drafting
- **Pilot narrowing.** If a date must be protected, the founder can raise a change request (Milestones §7). Candidates for a narrower pilot, in order of least harm:
  - CMS blog
  - FIN-04 profitability detail
  - ANA dashboards beyond ANA-01/02
  - coupons
  - social login

  **Never cut:** RBAC, webhook and inventory correctness, audit, backups.

## 5. Dependency graph

### 5.1 Phase dependencies

```mermaid
flowchart LR
  P0[P0 Audit] --> P1[P1 Foundation]
  P1 --> P2[P2 Identity & RBAC]
  P1 --> P3[P3 Design system & shells]
  P2 --> P3
  P2 --> P4[P4 CMS & catalogue]
  P3 --> P4
  P4 --> P5[P5 Booking, inventory, payments]
  P5 --> P6[P6 Check-in]
  P2 --> P7[P7 CRM & proposals]
  P4 -. service catalogue .-> P7
  P7 --> P8[P8 Operations & finance]
  P5 --> P8
  P5 --> P9[P9 Notifications & support]
  P2 -. email provider .-> P9
  P5 --> P10[P10 Reports & audit]
  P7 --> P10
  P8 --> P10
  P6 --> P11[P11 QA & security]
  P9 --> P11
  P10 --> P11
  P11 --> P12[P12 UAT & launch]
```

### 5.2 Module and technical dependencies (critical path is in bold)

```mermaid
flowchart TD
  ENV[Env validation, logging, health, CI] --> DB[packages/db + migration state]
  DB --> AUTH[**auth: sessions, OTP, MFA**]
  AUTH --> RBAC[**rbac: evaluator, guards, scopes, audit**]
  RBAC --> ADMIN[admin-web modules]
  REDIS[Redis + BullMQ worker] --> HOLDEXP[hold-expiry jobs]
  REDIS --> NOTIF[notification jobs]
  S3[S3 storage + CDN] --> MEDIA[event media / CMS / receipts]
  RBAC --> CAT[**catalogue: cities, venues, events, publication**]
  MEDIA --> CAT
  CAT --> TT[**ticket types + inventory**]
  TT --> ORD[**orders + holds**]
  HOLDEXP --> ORD
  GW[Razorpay merchant account] --> PAY[**payments + webhooks + ledger**]
  ORD --> PAY
  PAY --> TIX[**QR ticket issuance**]
  TIX --> CHK[check-in]
  PAY --> REF[refunds + reconciliation]
  EMAIL[Email provider + DNS] --> AUTH
  EMAIL --> NOTIF
  DLT[SMS DLT registration] --> AUTH
  RBAC --> CRM[leads, pipeline, proposals]
  CRM --> OPS[event projects, budget, incidents]
  PAY --> FIN[invoices, profitability]
  OPS --> FIN
  PAY --> RPT[reports & exports]
  CRM --> RPT
  FIN --> RPT
```

## 6. Founder decisions required

**Founder instruction (2026-12-18):** "Do not start implementation while the remaining founder decisions D6–D17 are unresolved." **Satisfied the same day:** every decision is decided or deferred (`DECISION_LOG.md` §3).

| ID | Decision | Outcome / recommendation | Needed by | Status |
|---|---|---|---|---|
| **D1** | Code baseline and branch strategy | **`launching-soon` is the R1 development branch** (`38a298f`). No merge or push without approval. | Phase 1 | ✅ Decided |
| **D2** | Disposition of the vendor-marketplace code (ADR-011) | **Retain, exclude from R1, isolate with flags.** Never delete tables, migrations, APIs or data. | Phase 1 | ✅ Decided |
| **D3** | Backend architecture (ADR-004) | **NestJS modular monolith**, incremental migration, no microservices | Phase 1 | ✅ Decided |
| **D4** | Monorepo tooling (ADR-001/002) | **npm workspaces + Turborepo**; TRD app layout, migrated incrementally | Phase 1 | ✅ Decided |
| **D5** | Hosting data layer | **VPS, PostgreSQL + Prisma, Redis + BullMQ, S3-compatible storage (R2 vs S3 evaluation), GitHub Actions, nginx, separate staging and production.** Verify the migration state; no destructive change without approval and a backup. | Phase 1 | ✅ Decided (details evaluated in Phase 1) |
| D6 | Payment gateway: final integration | Razorpay hosted checkout, auto-capture. Onboarding may start now, with no integration. | Phase 5 entry | ⏸ Deferred |
| D7 | Providers | Sentry foundation (with scrubbing); start DLT now; choose email before Phase 2 | Phase 1 / Phase 2 entry | ✅ Decided |
| D8 | Customer authentication methods | — | Phase 2 entry | ⏸ Deferred |
| D9 | Staff roles, permissions and limits | — | Phase 2 entry | ⏸ Deferred |
| D10 | Check-in device strategy | — | Phase 6 entry | ⏸ Deferred |
| D11 | Fees, GST and refund policy | CA review before any payment implementation | Phase 5 entry | ⏸ Deferred |
| D12 | Initial event formats | — | Phase 4 entry | ⏸ Deferred |
| D13 | Domains and identifiers | `admin.` and `api.` approved; `com.lastpromise.app` subject to availability and account-control checks. Nothing about DNS or TLS is assumed. | Phase 1 | ✅ Decided (conditional) |
| **D14** | Production diagnostics and the 502 fix | **Read-only diagnosis authorised.** Fix needs approval (G0). | Immediately | ✅ Decided (read-only) |
| D15 | Storage and legal | Technical default: S3 Mumbai for private and PII data; R2 for public media only after legal review. Legal policies deferred. Not a compliance confirmation. | Storage: Phase 1; legal: Phase 5 entry | ✅ Storage decided / ⏸ legal deferred |
| D16 | Team and timeline | 2–3 engineers + part-time QA; re-baseline after Phase 1; no fixed launch date | Phase 1 | ✅ Decided |
| D17 | Document naming | Renamed with `git mv` (`38700e2`) | Phase 1 | ✅ Done |
| **D18** | Track ownership | This track = **Admin Panel + Backend API only**; customer web and mobile are the other developer's. Conflicts P1-C3…P1-C9 open (`DECISION_LOG.md` §4.2). | Phase 1 | ✅ Decided / conflicts open |
| **D19** | Branches | Never push `launching-soon`; one branch per phase, pushed after approval | Phase 1 | ✅ Decided |

### 6.1 Document conflicts: resolved

All eight conflicts are resolved (founder instruction 1, 2026-12-18). The full rationale is in `DECISION_LOG.md` §2.

| # | Conflict | Resolution |
|---|---|---|
| C1 | TRD: NestJS vs repository docs: "one backend = Next.js" | **Resolved by D3:** NestJS modular monolith. The repo docs are superseded (marked historical in Phase 1). |
| C2 | PRD §6 excludes the vendor marketplace and messaging; the repository implements them | **Resolved by D2:** excluded from R1, retained and isolated by flags. |
| C3 | ADM-18 lists WhatsApp templates in R1; NOT-04 WhatsApp is R2 | **Resolved by founder instruction 2:** WhatsApp is **out of R1**. ADM-18 in R1 = email, push and SMS templates only. |
| C4 | Permission action names differ (PRD superset vs TRD) | **Resolved:** the registry uses the PRD superset (`cancel`, `postpone`, `refund`, `adjust`, `check_in`, `undo_check_in`). Every TRD action maps to one of them. |
| C5 | PRD "no native admin app" vs TRD camera permission | **Resolved:** admin-web scanner; the customer app requests no camera permission. Device choice still open at D10. |
| C6 | The Milestones document expects `docs/PRD.md` etc. | **Resolved by D17:** renamed with `git mv` to `docs/PRD.md`, `docs/TRD.md` and `docs/RELEASE_1_MILESTONES.md`; all references updated; content unchanged. |
| C7 | "R1"/"R2" in `docs/launch/*` mean the 2026-12 website gates | **Resolved:** in this documentation set, "R1" always means PRD Release 1. `docs/launch/*` and `docs/mobile/*` get a "historical" banner in Phase 1 (Milestone 1.11). |
| C8 | PRD §6 "email/push/SMS as selected" vs NOT-03 SMS/OTP in R1 | **Resolved:** SMS is in R1 for OTP and critical transactional messages only, **conditional on DLT registration** (D7). If DLT is late, OTP falls back to email and the PRD gap is reported. |

## 7. External accounts and access required

These are names only. **Never send secrets in chat or commit them.** Each goes into the environment's secret store.

| Account / access | Purpose | Needed by |
|---|---|---|
| GitHub repository admin | Branch protection, Actions, secrets | Phase 1 |
| VPS SSH access (non-root deploy user) + nginx config | Incident fix, systemd, deploys | Immediately / Phase 1 |
| Production and staging PostgreSQL (migrator + runtime roles) | Migrations, application | Phase 1 |
| Redis | Queues, caches | Phase 1 |
| S3-compatible storage + CDN | Media, private documents | Phase 1 |
| Sentry (or equivalent) and an uptime monitor | Observability | Phase 1 |
| DNS registrar / DNS provider | `admin.` and `api.` hostnames, email SPF/DKIM/DMARC, AASA and assetlinks | Phase 1 |
| Transactional email provider | OTP, verification, notifications | Phase 1–2 |
| SMS provider + DLT entity and templates | Phone OTP, critical SMS | Phase 1 (start), Phase 2/9 |
| Razorpay merchant account (test + live keys, webhook secret) | Payments | Phase 1 (start), Phase 5 |
| Apple Developer + App Store Connect; Google Play Console; Expo/EAS | Builds, push, store submission | Phase 1 (verify), Phases 9 and 12 |
| Firebase project (FCM) / APNs key | Push | Phase 9 |
| Maps provider key | Venue maps | Phase 4 |
| Analytics provider | Funnel (ANA-02) | Phase 4–5 |

## 8. Proposed Phase 1 scope (for approval at gate G1)

**Blocked until G1:** D6–D17 decided or deferred, plus the founder's explicit go-ahead.

**Ordered first steps, once approved:**
1. `git switch -c launching-soon --track origin/launching-soon`, then confirm `HEAD = 38a298f` and a clean tree. The untracked `docs/` from `development` is carried over and committed on a docs branch off `launching-soon`. No push without approval.
2. A root `.gitignore` (RISK-S01) and the XFF fix (RISK-S04), each as its own PR.
3. The 502 fix, **only if approved separately at G0**. It may happen before step 1.
4. The workspace steps of ADR-001 §2 (G2 per merge), with marketplace isolation flags added before the customer-web move.
5. Read-only migration-state verification, then the R2 vs S3 evaluation, then the api, worker and admin-web skeletons, CI and staging.

**Likely changed areas** (as planned before D18. Under D18 this track does **not** change `apps/customer-web/**`, `src/lib/enquiries/security.ts` or the marketplace flag wrapper, and changes the root workspace files additively only; see `OWNERSHIP_AND_CLEANUP_AUDIT.md` §5):
- root workspace files (`package.json` with `workspaces`, `turbo.json`, a single `package-lock.json`)
- `apps/customer-web/**` (moved from the root)
- `apps/admin-web/**` (new shell)
- `apps/api/**` and `apps/worker/**` (new skeletons)
- `packages/db/**` (Prisma moved) and `packages/config/**`
- `.github/workflows/ci.yml`, `infrastructure/**`, `docker-compose.yml`
- `.gitignore`
- `src/lib/enquiries/security.ts` (XFF fix)
- the marketplace flag wrapper (route wrapper + mobile route registration). Marketplace logic itself is unchanged.
- `docs/**` (historical markers)

**No R1 product features.** No migrations against shared databases, except a read-only migration-state check with authorisation. **No deletion or rename of marketplace code, tables, migrations or APIs.**

**Phase 1 verification commands.** Exact commands will be listed in the Phase 1 report:
- `npm ci`
- `npx turbo run lint typecheck test build`
- `FEATURE_MARKETPLACE=on` marketplace test suite, plus a flag-off 404 test
- `npm exec --workspace apps/mobile -- expo-doctor`
- `npx expo export` single-React check
- API `/health/ready` against Docker Compose
- CI run link

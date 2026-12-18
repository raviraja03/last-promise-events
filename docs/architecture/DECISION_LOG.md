# Release 1 — Decision Log

**Created:** 2026-12-18 · Kept current at every gate.

**Phase 0 verdict (founder, 2026-12-18):** **PASS WITH ACCEPTED RISKS.**
**Phase 1:** G1 is satisfied (D1–D17 are decided or deferred, 2026-12-18). **Milestone 1.1 only is authorised.** Each later milestone needs separate approval. No production change, migration or deployment is authorised.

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

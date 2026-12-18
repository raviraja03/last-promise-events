# Release 1 — Decision Log

**Created:** 2026-12-18 · Kept current at every gate.

**Phase 0 verdict (founder, 2026-12-18):** **PASS WITH ACCEPTED RISKS.**
**Phase 1:** **BLOCKED** until (a) D6–D17 are each decided or explicitly deferred, and (b) the founder gives explicit approval (gate G1, `RELEASE_1_EXECUTION_PLAN.md` §3B).

## 1. Decided

| ID | Decision (founder, 2026-12-18) | Applied in | Migration impact | Business impact |
|---|---|---|---|---|
| **D1** | `launching-soon` is the R1 development branch. Verify a clean tree and the exact commit. No merge or push without approval. | Plan §1, Audit §2.1, RISK-P01 closed | Commit verified: `38a298f3f88c2939cd3136e7113cb58a51c4bd3d`. The local tree is **not clean** (untracked `docs/`) and is checked out on `development`. The switch and docs commit are Phase 1 step 1. | Settles the code baseline. The mobile app, identity and packages are reused, so less rework. |
| **D2** | Retain the marketplace code. Exclude it from R1. Never delete tables, migrations, APIs or data. Isolate it. | ADR-011, ADR-003, ADR-005 §4, API plan §7, RISK-P02 closed, new RISK-D08 | **No renames or drops.** R1 uses `catalogue_events` instead of `events`. Shared tables (users, sessions, audit, media, push) change **additively only**. Runtime flags `FEATURE_MARKETPLACE` and `EXPO_PUBLIC_FEATURE_MARKETPLACE`; marketplace tests stay in CI. About +0.5 ew. | The R2 asset is preserved. Users and store reviewers never see it in R1. Small ongoing maintenance cost. |
| **D3** | NestJS + TypeScript modular monolith. No microservices. Incremental migration. Existing functionality stays operational until its replacement is tested and approved. | ADR-004, RISK-A01 closed | A new `apps/api` and `apps/worker`. Legacy Next.js routes are retired one by one, first disabled by flag, then deleted in a later approved PR. The marketplace routes stay in place. | Matches the TRD (guards, OpenAPI, workers). A strangler migration means no service gap during the transition. |
| **D4** | npm workspaces + Turborepo. Layout: `apps/{customer-web, admin-web, mobile, api, worker}` + `packages/*`. Preserve the code and migrate incrementally. | ADR-001, ADR-002, RISK-T08 reduced | Five ordered PRs (ADR-001 §2). The website moves to `apps/customer-web` along with the deploy-path change. A single root `package-lock.json`. | Keeps the npm-only rule, so lower tooling risk than pnpm. |
| **D5** | Keep the Ubuntu VPS, PostgreSQL + Prisma. Add Redis + BullMQ. S3-compatible storage (evaluate R2 vs S3). GitHub Actions, nginx. Separate staging and production. Verify the migration state; never make a destructive production change without approval and a verified backup. | ADR-010, ADR-005, RISK-T12 | A read-only `prisma migrate status` on every shared DB before any R1 migration. The storage driver is built against the S3 API. New infrastructure: Redis, buckets, staging host. | Low hosting cost. The VPS stays a single point of failure (accepted for the pilot). The data-residency question goes with D15. |
| **D14** | Read-only diagnosis of the 502 is authorised. No restart, change or redeploy without a fix plan and rollback approved. | `INCIDENT_502_DIAGNOSIS.md`, RISK-O01 → Mitigating | None (no change made). | The site has been down ≥ 2 days and no enquiries are received. **Approving the fix (G0) is the highest-value action available now.** |

**Additional founder instructions, applied:**
- WhatsApp is out of R1 (C3).
- Marketplace data and functionality are preserved (D2).
- R1 scope = customer web, mobile, event management, bookings, payments, tickets, check-in, admin, CRM and RBAC.
- No implementation while D6–D17 are unresolved (G1).
- No push, merge, deploy or production change.

## 2. Document conflicts C1–C8: resolved

| # | Conflict | Resolution | Basis |
|---|---|---|---|
| C1 | TRD: NestJS vs the repo's prior docs: "one backend = Next.js" | NestJS modular monolith. The prior docs are superseded and marked historical in Phase 1. | D3 |
| C2 | PRD excludes the marketplace and messaging; the repo implements them | Excluded from R1, retained and flag-isolated | D2 |
| C3 | ADM-18 lists WhatsApp templates in R1; NOT-04 is R2 | **WhatsApp out of R1.** ADM-18 in R1 = email, push and SMS templates. | Founder instruction 2 |
| C4 | Permission action names differ between the PRD and the TRD | The registry uses the PRD superset (`cancel`, `postpone`, `refund`, `adjust`, `check_in`, `undo_check_in`); every TRD action maps onto it | Architecture (superset is lossless) |
| C5 | PRD "no native admin app" vs TRD camera permission | Admin-web browser scanner; no camera permission in the customer app | ADR-003; devices in D10 |
| C6 | The Milestones document expects `docs/PRD.md` etc. | The actual `docs/Last_Promise_Events_*.md` paths are referenced everywhere. A rename only if D17 approves. | D17 |
| C7 | "R1/R2" in `docs/launch/*` means the website launch gates | In this documentation set "R1" always means PRD Release 1. A historical banner is added in Phase 1. | ADR-011 §6 |
| C8 | PRD "SMS as selected" vs NOT-03 SMS/OTP in R1 | SMS in R1 for OTP and critical transactional messages, **conditional on DLT**. If DLT is late, OTP falls back to email and the gap is reported. | D7 |

## 3. Open decisions D6–D17: register for founder approval

**Each needs one of three answers: *Approve recommendation*, *Decide differently*, or *Defer to phase X*.** G1 requires every row to have one.

| ID | Decision | Recommendation | Business impact | Technical impact | Needed by | If deferred |
|---|---|---|---|---|---|---|
| **D6** | Payment gateway, checkout mode, capture | **Razorpay, hosted checkout, auto-capture** | Merchant onboarding (KYC) takes calendar time, so start it now. Fees are per Razorpay's current rates (to verify). | Hosted checkout keeps card data off our systems (lighter PCI scope) and needs no native SDK. Webhook-authoritative state machine (ADR-008). | Onboarding: now. Build: Phase 5. | Phase 5 slips one-for-one with any onboarding delay |
| **D7** | Providers: email, SMS + DLT, push, maps, analytics, error monitoring | Choose a transactional email provider with an Indian deliverability record; an SMS provider with **DLT registration started now**; Expo push (→ FCM/APNs); Sentry; maps and analytics chosen in Phase 4 | Recurring provider costs. DLT registration is legally required for commercial SMS in India and takes weeks. | Email is a Phase 2 prerequisite (OTP, invitations). Provider adapters behind interfaces. | Email: Phase 2. SMS: Phase 2/9. Maps: Phase 4. | Email OTP only. Phone OTP is reported as a PRD gap. |
| **D8** | Customer authentication | **Phone + email OTP, optional password, guest checkout with a verified contact, no social login in R1** | Low-friction sign-up raises conversion. Guest checkout reduces cart abandonment. | One identity table. OTP rate limiting and anti-enumeration. Social login is deferred, which avoids extra store-review work. | Phase 2 | Phase 2 cannot finish its auth flows |
| **D9** | Role owners, default grants, approval thresholds, MFA | **TOTP MFA for all staff except read-only Viewers.** Engineering drafts the 10 role templates in Phase 2; the founder sets the refund and discount thresholds. | Controls fraud and insider risk on refunds and exports | Seeds for the role templates. The thresholds are settings, not code. | Phase 2 | Phase 2 ships with conservative defaults (Super Admin approves everything) |
| **D10** | Check-in devices, network, offline | **Admin-web scanner on staff phones. No offline mode in R1.** A paper or manual-lookup fallback. | No hardware spend; uses existing phones | Browser camera API; atomic single-use check-in. Offline needs conflict resolution, so R2. | Phase 6 | Phase 6 UAT cannot run |
| **D11** | Fee model, GST, refund policy, hold TTL, purchase limits | **CA review of GST and the fee model. Hold TTL 10 min. Per-order limit (e.g. 10).** Refund policy per event type. | Directly sets revenue, tax compliance and customer trust | Settings drive the checkout arithmetic and refund rules. Tax rates are versioned. | Phase 5 | Phase 5 blocked: prices and tax cannot be computed |
| **D12** | First 3–5 event formats; service catalogue; positioning | **A business decision.** Engineering recommends picking formats that use only R1 capabilities (ticketed and RSVP). | Defines the launch offer and the content to write | Seeds the categories and tags; the CMS content | Phase 4 | Phase 4 builds with placeholder taxonomy; no launch content |
| **D13** | Domains and identifiers | **`admin.lastpromiseevents.com`, `api.lastpromiseevents.com`. Confirm ownership of `com.lastpromise.app`. Apple and Google org accounts held by the company.** | Store accounts under the company protect ownership | DNS, TLS, nginx server blocks. Hostname separation fixes RISK-T11. | Phase 1 | Phase 1 cannot deploy the api or admin-web to staging |
| **D15** | Legal: privacy (DPDP Act), terms, refund policy, safety and code of conduct, retention | **Engage counsel now.** Also decide on data residency (affects R2 vs S3). | Legal exposure; store submission requires a privacy policy | Retention drives `deleted_at` and purge jobs. Residency drives the storage choice. | Storage: Phase 1. Policies: Phase 5 and launch. | Launch blocked (Milestones launch gate) |
| **D16** | Team size, launch-date re-baseline, pilot KPIs, budget | **Plan on 2–3 engineers plus part-time QA and design.** Re-baseline after Phase 1 from measured velocity (49–79 ew ≈ 4–9 months). | Sets the launch date and burn | Determines how many phases can run in parallel (§5.2 critical path) | Phase 1 | Plans assume 2 engineers (the slower end) |
| **D17** | Rename the docs to `docs/PRD.md`, `docs/TRD.md`, `docs/RELEASE_1_MILESTONES.md` | **Yes**, with `git mv` in the Phase 1 docs commit (history kept) | None | Path references updated in one PR | Phase 1 | Keep the long names; references already work (C6) |

**Can start now, before G1, with no engineering:**
- Razorpay onboarding (D6)
- SMS DLT registration (D7)
- legal engagement (D15)
- Apple and Google account checks (D13)
- SSH access and the 502 fix approval (D14 / G0)

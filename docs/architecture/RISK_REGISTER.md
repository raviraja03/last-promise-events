# Release 1 — Risk Register

**Prepared:** 2026-12-18 · Release 1, Phase 0 · **Revised:** 2026-12-18 after founder decisions D1–D5 and D14 (`DECISION_LOG.md`) · **Revised:** 2026-12-18 for D18–D19 (track ownership, §5C) · **Review cadence:** at every phase gate

## Scoring

| Field | Values |
|---|---|
| Likelihood (L) | 1 = unlikely · 2 = possible · 3 = likely |
| Impact (I) | 1 = minor · 2 = significant · 3 = severe (security breach, money loss, launch blocked, legal exposure) |
| **Severity** = L × I | 7–9 **Critical** · 4–6 **High** · 2–3 **Medium** · 1 **Low** |
| Status | Open · Mitigating · Accepted · Closed |

**Owners are proposed.** The founder confirms them (D16).

## 1. Immediate: act before Phase 1 starts

| ID | Risk | Evidence | L | I | Sev | Owner | Mitigation | Status |
|---|---|---|---|---|---|---|---|---|
| RISK-S01 | **Secrets could be committed.** The checked-out branch `development` has **no `.gitignore`**. At audit start an untracked `.env` with 9 keys (DB URLs, admin hash and session secrets, idempotency and rate-limit secrets) sat in the working tree. It was removed during the audit, outside this work. Any `.env` placed there again would be picked up by `git add -A`. | `git status` on `development`. `.env` key names checked, values not read. | 2 | 3 | **6 High** | Founder / repo owner | Do not run `git add -A` on `development`. Switch to the approved baseline branch (which has a `.gitignore`) or add a `.gitignore` before any commit. If `.env` was ever pushed anywhere, rotate every secret in it. A gitleaks scan joins CI in Phase 1. | **Mitigated on `launching-soon`:** its `.gitignore` ignores `.env*` (except `.env.example`) and `node_modules`. The working copy is now on `launching-soon`; `development` still has no `.gitignore`. |
| RISK-O01 | **Production website down.** Every path returned 502 on 2026-12-16. Enquiries cannot be submitted. | `docs/launch/INCIDENT_2026-12-16_502.md`. **Re-verified externally on 2026-12-18 (D14, read-only):** nginx/1.24.0 returns its default 502 page on every path in 0.7–2.1 s; DNS and TLS are healthy. The upstream Node app is not answering. See `INCIDENT_502_DIAGNOSIS.md`. | 3 | 3 | **9 Critical** | Server owner (D14) | An **R1 defect**. Next: read-only server-side diagnosis (needs SSH access), then the proposed fix (systemd unit, `.env` restore, build, `proxy_pass` check) with rollback, **executed only after approval (G0)**. | **Mitigating** (diagnosis) |
| RISK-P01 | **No agreed code baseline.** `main` (24 Nov) is the website + enquiries, `launching-soon` (16 Dec) is website + marketplace + mobile, and `development` (17 Nov) is one README. Production's deployed commit is unknown. | `git for-each-ref` | 3 | 2 | **6 High** | Founder (D1) | **Decided (D1):** `launching-soon` (`38a298f`, verified) is the R1 development branch. No merge or push without approval. The residual item, switching the local checkout and committing the docs, is a Phase 1 step 1. The production deployed commit is still unknown (see O01). | **Closed** (decided) |
| RISK-P02 | **Scope conflict.** About 70% of the existing backend and mobile features are a vendor marketplace, which PRD v2 places in R2/R3 and explicitly excludes from R1. | ADR-011, gap analysis §3 | 3 | 3 | **9 Critical** | Founder (D2) | **Decided (D2):** retain, exclude from R1, isolate with flags; never delete tables, migrations, APIs or data (ADR-011). The residual risk moves to RISK-D08 (regression) and RISK-T11 (dual namespaces). | **Closed** (decided) |
| RISK-A01 | **Architecture conflict.** The TRD mandates a NestJS API, a separate admin app and a worker. The repository's documented prior decision is "one backend = Next.js route handlers". | ADR-004 | 3 | 2 | **6 High** | Founder (D3) | **Decided (D3):** NestJS modular monolith, incremental migration, no big-bang rewrite. Residual: the migration complexity in RISK-D03. | **Closed** (decided) |

## 2. Security

| ID | Risk | Evidence | L | I | Sev | Owner | Mitigation | Phase | Status |
|---|---|---|---|---|---|---|---|---|---|
| RISK-S02 | **Single shared admin identity.** No staff accounts, RBAC or MFA. Every admin action is attributed to one email, and anyone holding the password has full access, including private vendor KYC documents. | `src/lib/admin-auth.ts`, `src/app/api/v1/media/[id]/route.ts` | 3 | 3 | **9 Critical** | Eng lead | Phase 2: staff identities, TOTP MFA, RBAC (ADR-006/007). Until then: a strong unique password, admin IP restriction at nginx, and no sharing. | 2 | **Mitigating (D22, not deployed):** staff accounts with invitations, TOTP MFA and per-person audit are built in `apps/api` and admin-web. Closes when deployed and the env admin is retired via `seed:super-admin`. |
| RISK-S03 | **RBAC missing.** The mandatory R1 deny-by-default, scoped RBAC does not exist. Every protected admin module depends on it. | Gap analysis ADM-02..11 | 3 | 3 | **9 Critical** | Eng lead | Phase 2 is gated by the RBAC matrix tests. Guards fail closed, and a CI route-enumeration test is added. | 2 | **Mitigating (D22, not deployed):** deny-by-default scoped RBAC, delegation ceiling, last-Super-Admin guard, route-enumeration and 22 security tests. Grants are pending D9; the draft matrix is not applied. |
| RISK-S04 | **Rate-limit IP spoofing.** The legacy enquiry endpoint **and the admin login throttle** derive the client IP from the first `X-Forwarded-For` entry. On the nginx VPS, a client can rotate that header to bypass the 5/h enquiry and 8/15 min admin-login limits, unless nginx overwrites XFF (unverified). The v1 API correctly uses `TRUSTED_IP_HEADER`. | `src/lib/enquiries/security.ts#getRequestIpHash`, `src/app/api/admin/session/route.ts` | 2 | 3 | **6 High** | Eng lead | Phase 1: all routes use the trusted-header helper. nginx sets `X-Real-IP $remote_addr` and overwrites `X-Forwarded-For`. Add an nginx-level `limit_req` on the login paths. | 1 | Open |
| RISK-S05 | **Long-lived bearer tokens, no rotation.** Customer sessions last 30 days idle and 180 days absolute with one token. A stolen token stays valid for months. | `src/server/auth/session.ts` | 2 | 2 | **4 High** | Eng lead | Access + rotating refresh tokens with reuse detection (ADR-006). | 2 | **Partial (D22):** staff use 15-min access and rotating refresh tokens with reuse detection. Customer sessions are unchanged until D8. |
| RISK-S06 | **CSP allows `'unsafe-inline'` scripts.** XSS defence-in-depth is weakened on the site that will host checkout. | `next.config.ts` | 2 | 2 | **4 High** | Eng lead | Nonce-based CSP for the authenticated and checkout routes. Static marketing pages can keep the hash-free CSP. The gateway checkout domains are added explicitly. | 3, 11 | Open |
| RISK-S07 | **Unverified tooling advisories.** Dependency advisories were reported in tooling (`cross-spawn`, `effect`, `minimatch`) and `eslint@9.39.5` is end-of-life. | `docs/launch/PROJECT_AUDIT.md` §3, the `npm ci` warning in this audit, and the audit results in `REPOSITORY_AUDIT.md` §7 | 2 | 2 | **4 High** | Eng lead | CI `audit` gate (high/critical fail on runtime deps). Review the tooling advisories case by case. Upgrade ESLint with the Next lint config. | 1 | Open |
| RISK-S08 | **Private files on local disk.** Verification documents (and future contracts and receipts) sit on the web host's disk, with no backup or encryption-at-rest evidence. | `src/server/storage.ts` | 2 | 3 | **6 High** | DevOps | Private S3 bucket, signed URLs, versioning and encryption (ADR-010). Migrate existing files. | 1, 4 | Open |
| RISK-S09 | **Payment and webhook security.** Webhook forgery, replay or amount tampering could create unpaid tickets. Nothing exists yet. | ADR-008 | 2 | 3 | **6 High** | Eng lead | Raw-body signature check, unique event IDs, server-side amounts, amount match, and the full Phase 5 test list. | 5 | Open |
| RISK-S10 | **Guessable or PII-bearing QR tokens.** The existing reference generator gives about 30 bits of randomness. If it were reused for tickets, the tokens would be forgeable. | `src/server/references.ts` | 2 | 3 | **6 High** | Eng lead | ≥128-bit random opaque tokens, no PII, and an atomic single-use transition (Phase 5/6). | 5, 6 | Open |
| RISK-S11 | **Data exposure through over-broad admin reads.** No field masking and no export controls. | Admin enquiry API returns full PII | 2 | 2 | **4 High** | Eng lead | Field masking by permission (ADR-002), the `reports.export` permission with purpose capture and audit. | 2, 10 | Open |
| RISK-S12 | **Audit trail is incomplete and mutable.** Admin enquiry edits are not in `audit_log`. There is no before/after or request ID, and the runtime DB role can modify the audit table. | `src/app/api/admin/enquiries/[id]/route.ts`, `src/server/notify.ts` | 3 | 2 | **6 High** | Eng lead | A uniform audit writer, an append-only DB role (ADR-005/007). | 2 | **Partial (D22):** `admin_audit_logs` is append-only by trigger, with before/after, request ID and redaction, for staff and RBAC actions. The website `audit_log` and an append-only DB role are still open. |
| RISK-S13 | **Admin-web CSRF token and step-up re-authentication are not built.** ADR-006 asks for a CSRF token on top of SameSite=Strict and Origin checks, and for re-authentication before high-risk actions. Today admin-web relies on `__Host-` SameSite=Strict cookies and Next.js's Server Action Origin check. Critical RBAC actions are Super-Admin-only within a 12 h MFA session. | D22.12–13 | 1 | 2 | **2 Medium** | Eng lead | Add a double-submit token and step-up (fresh TOTP within 10 min) before refunds and other financial actions ship (Phase 5). | 5 | Open |

## 3. Delivery, scope and schedule

| ID | Risk | Evidence | L | I | Sev | Owner | Mitigation | Status |
|---|---|---|---|---|---|---|---|---|
| RISK-D01 | **The R1 scope is large compared with the remaining time.** 69 of 97 R1 modules are missing, the estimate is 49–79 engineer-weeks (revised after D2/D4/D5), and the earlier "launch 2027-01-01" target in `docs/LAUNCH_PLAN.md` cannot hold R1 scope. | Gap analysis, execution plan §4 | 3 | 3 | **9 Critical** | Founder (D16) | Re-baseline the launch date after Phase 1. Consider a pilot with a narrowed set of R1 modules as a formal change request. Never silently cut RBAC, payment or inventory correctness. | Open |
| RISK-D02 | **Positioning and content mismatch.** The current site sells premium weddings and destination events; PRD v2 is a Jaipur social-experiences platform plus managed events. The service catalogue does not match PRD OPS-01. | `src/data/services.ts` | 3 | 2 | **6 High** | Founder (D12) | Decide the first 3–5 owned formats and the service list before Phase 4. Content comes from the business, never invented. | Open |
| RISK-D03 | **Migration complexity.** Moving the website into `apps/customer-web` and porting the backend to NestJS while production is fragile. | ADR-001/004 | 2 | 2 | **4 High** | Eng lead | Strangler migration. The website move goes in one PR with a deploy rehearsal on staging. Legacy routes stay live until their replacements pass tests. | Open |
| RISK-D04 | **Unknown production data state.** It is not known whether the marketplace migration (16 Dec) was applied to production, or whether real users or vendors exist. A wrong assumption risks data loss or a failed migration. | ADR-005 | 2 | 3 | **6 High** | Server owner | Read-only `prisma migrate status` and a row-count check in production (with authorisation) before writing any R1 migration. | Open |
| RISK-D05 | **Mobile rework.** Mobile feature screens are marketplace screens. R1 needs different journeys, so store submission timing is at risk. | ADR-003 | 3 | 2 | **6 High** | Mobile lead | Reuse the shell. Plan the store submission for Phase 12 with a 2–3 week buffer for review and rejection. | Open |
| RISK-D06 | **Generated and AI-assisted code needs review.** Much of `launching-soon` was produced quickly, with thin tests (12 unit tests). | `tests/` | 2 | 2 | **4 High** | Eng lead | Human code review on every PR. Integration tests are added when code is ported. Do not port marketplace code into R1. | Open |
| RISK-D07 | **Key-person and access risk.** Server access, store accounts, the domain registrar and the DB credentials may sit with a single person, and they are not documented. | Incident doc "no server access" | 2 | 3 | **6 High** | Founder | Access inventory in Phase 1 (names of systems and owners only, never secrets in docs). A shared password manager or secret store with two admins. | Open |
| RISK-D08 | **Marketplace regression during restructuring.** The workspace moves, the shared-identity changes and the flag wrapper could break the retained marketplace, which the founder requires to stay preserved (D2). | Founder D2 + ADR-001 §2 | 2 | 2 | **4 High** | Eng lead | Marketplace tests stay in CI and run with the flag on. Additive-only changes to shared tables. Each workspace step is its own PR (gate G2). A staging smoke test with the flag on before each release. | Open |
| RISK-D09 | **Pending decisions D6–D17 block the start.** Phase 1 cannot begin until they are decided or deferred (founder instruction 6). External lead times (Razorpay, DLT, stores, legal) run in calendar time. | Execution plan §3B G1 | 3 | 2 | **6 High** | Founder | **Closed 2026-12-18:** D6–D17 decided or deferred (`DECISION_LOG.md` §3). Deferred items carry phase-entry deadlines. | **Closed** |
| RISK-D10 | **Production fix while Phase 1 is blocked.** The site stays down until a G0-approved fix is applied. Lost enquiries and SEO decay grow daily. | `INCIDENT_502_DIAGNOSIS.md` | 3 | 2 | **6 High** | Founder / server owner | Approve the server-side read-only diagnosis and the fix plan independently of Phase 1. They are separate gates. | Open |

## 4. External dependencies (lead time outside engineering control)

| ID | Dependency | Needed by | L | I | Sev | Owner | Mitigation | Status |
|---|---|---|---|---|---|---|---|---|
| RISK-E01 | **Payment gateway merchant onboarding.** Razorpay KYC, settlement account and webhook URL approval. | Phase 5 (test mode); launch (live) | 2 | 3 | **6 High** | Founder (D6) | Start onboarding in Phase 1. Build against the fake provider and test mode. | Open |
| RISK-E02 | **SMS / OTP: DLT registration.** India requires DLT entity and template registration before transactional SMS can be sent. | Phase 2 (if phone OTP), Phase 9 | 3 | 2 | **6 High** | Founder (D7) | Start registration in Phase 1. Email OTP and password login are the fallback until SMS is live. | Open |
| RISK-E03 | **Transactional email provider and domain authentication** (SPF, DKIM, DMARC). Without it, customer registration returns 503 in production. | Phase 2 | 3 | 2 | **6 High** | Founder (D7) | Choose a provider and configure DNS in Phase 1. | Open |
| RISK-E04 | **Apple and Google developer accounts, bundle IDs, store review.** `com.lastpromise.app` ownership is unverified. Store review is uncontrollable. | Phase 9 (push), Phase 12 | 2 | 3 | **6 High** | Founder (D13) | Verify accounts in Phase 1. Submit an internal or TestFlight build early (Phase 5). | Open |
| RISK-E05 | **Hosting and database decision:** managed vs self-hosted Postgres, Redis, object storage, staging. | Phase 1 | 2 | 2 | **4 High** | Founder (D5) | Decide at Phase 0 approval. ADR-010 gives the recommendation. | Open |
| RISK-E06 | **Legal and policy approvals:** Privacy Policy (DPDP Act 2023), Terms, refund and cancellation policy, event safety and code of conduct, GST treatment. Engineering must not draft legal terms as final. | Phases 5, 9; launch gate | 3 | 3 | **9 Critical** | Founder / legal (D11, D15) | Start legal review in parallel with Phase 1. Placeholders are visibly marked and block go-live. | Open |
| RISK-E07 | **Maps provider** (Google Maps vs Mapbox): licensing and cost. | Phase 4 | 2 | 1 | **2 Medium** | Founder (D7) | Decide before Phase 4. Static map plus a deep link to a maps app is the fallback. | Open |
| RISK-E08 | **Image rights** for the current site imagery are undocumented (some files are byte-identical duplicates). | Launch | 2 | 2 | **4 High** | Founder | Confirm the licences or replace the images. | Open |

## 5. Technical and operational

| ID | Risk | L | I | Sev | Mitigation | Phase | Status |
|---|---|---|---|---|---|---|---|
| RISK-T01 | **Overselling under concurrency.** | 2 | 3 | **6 High** | ADR-009 conditional updates plus a CHECK, and concurrency tests on real Postgres in CI. | 5 | Open |
| RISK-T02 | **Duplicate check-in** across multiple scanners, or offline scanning conflicts. | 2 | 2 | **4 High** | An atomic `unused → checked_in` update. No offline mode until conflict rules are designed (TRD §10). Network contingency plan (D10). | 6 | Open |
| RISK-T03 | **Payment and order mismatch:** missed webhooks or stale `PENDING_PAYMENT` orders. | 2 | 3 | **6 High** | A reconciliation job every 15 minutes plus a daily settlement reconciliation, and alerts on variance. | 5 | Open |
| RISK-T04 | **No backups or restore evidence.** | 2 | 3 | **6 High** | Managed PITR or pgBackRest, and a restore drill before launch (ADR-010). | 1, 11 | Open |
| RISK-T05 | **Single VPS is a single point of failure** for every web surface plus the API and worker. | 2 | 2 | **4 High** | systemd supervision, monitoring and a rollback runbook. Accepted for the pilot; revisit at R2. | 1, 12 | Open |
| RISK-T06 | **No observability.** Outages are detected by chance, as the 502 was. | 3 | 2 | **6 High** | Health endpoints, uptime monitor, Sentry and alerts in Phase 1. | 1 | Open. **Partial (D21, not deployed):** `apps/api` has `/api/v1/health/live` and `/ready`, JSON logs and request IDs. Uptime monitor, Sentry and alerts are still to do. |
| RISK-T07 | **Name collisions in the schema** (`events`, `bookings`, `enquiries`). | 3 | 1 | **3 Medium** | ADR-005 §4: R1 uses non-colliding names (`catalogue_events`); no renames (D2). | 1–2 | Mitigating (decided) |
| RISK-T08 | **Expo and monorepo tooling.** npm-workspace hoisting could still produce duplicate React or Metro resolution issues. The risk is reduced: npm was chosen over pnpm (D4), so the existing npm rules hold. | 1 | 2 | **2 Medium** (was 4 High) | ADR-001 spike under npm workspaces. If it fails, keep mobile on path aliases until fixed. | 1 | Open |
| RISK-T09 | **Version skew:** TypeScript 5 vs 6, `@types/node@20` vs Node ≥ 22.6, and EOL ESLint 9.39. Next 16.4.6, React 19.3.0, Prisma 7.10.1 and Expo 58 are pinned. Their support status was **not verified online** in Phase 0. | 2 | 1 | **2 Medium** | The Phase 1 dependency review aligns the versions and records the support windows from official sources. | 1 | Open |
| RISK-T10 | **Tracked generated artefacts** (`src/generated/prisma`, `tsconfig.tsbuildinfo`, `next-env.d.ts` on `main`) cause noisy diffs and stale clients. **`tsc --noEmit` fails on a fresh checkout of `launching-soon`** until `prisma generate` runs (REPOSITORY_AUDIT §7 #3). | 3 | 2 | **6 High** | **Fixed in Milestone 1.1 (local, unpushed):** the files are untracked, and `npm run typecheck` = `prisma generate && next typegen && tsc --noEmit`. Verified on a fresh-checkout copy: `npm ci` plus `npm run verify` passes 8/8. | 1 | **Closed** (pending push approval) |
| RISK-T11 | **Two `/api/v1` namespaces.** The legacy marketplace `/api/v1` (Next.js, kept under D2) and the new NestJS R1 `/api/v1` could collide in routing, clients or docs. The mobile base URL could point at the wrong one. | 2 | 2 | **4 High** | Separate them by hostname (customer-web host vs the `api.` host, D13). The marketplace routes are flag-gated (404 when off). Separate OpenAPI documents. The mobile config names its API base URL explicitly per build profile. | 1 | Open |
| RISK-T12 | **Storage provider and data residency.** Cloudflare R2 may not keep data in India; the DPDP position on PII-bearing documents is still to be confirmed. **Reduced by D15:** private and PII data defaults to S3 Mumbai, and R2 is public-only after legal review. The legal confirmation is still pending. | 1 | 2 | **2 Medium** (was 4 High) | The R2 vs S3 evaluation (ADR-010 §4) is decided together with D15 legal input. Use the S3 API so the provider can be swapped. | 1 | Open |
| RISK-T13 | **The VPS Node version is unverified.** `apps/api` needs Node ≥ 24.7 for the built-in Argon2id (D22.10); an older runtime fails at the first sign-in. | 2 | 2 | **4 High** | Check `node -v` on the VPS (read-only) before deployment. Install Node 24 LTS for the API's systemd unit, and tune the Argon2id cost there. | 1 | Open |
| RISK-T14 | **Concurrency is untested on real PostgreSQL.** PGlite runs one session, so the `FOR UPDATE` paths (last Super Admin, refresh rotation, lockout counter) are covered functionally but not under real races. | 2 | 2 | **4 High** | CI service container with PostgreSQL 16 and parallel race tests (Milestone 1.9). | 1 | Open |
| RISK-T15 | **The shared schema now carries staff tables.** The Phase 4 migration is additive, but the website owner has not reviewed it yet, and nobody has applied it anywhere except a local PGlite test database. | 2 | 2 | **4 High** | The website owner reviews `prisma/migrations/20261219120000_staff_auth_rbac` before merge. Apply it to staging first with a backup, then to production at the deploy gate. Never apply it from `apps/api`. | 2 | Open |

## 5A. Payment, booking and QR risks (detail)

**Classification:** these use the same L × I scoring. For the Phase 0 brief's labels: Critical = CRITICAL, High = HIGH, Medium = MEDIUM, Low = LOW.

| ID | Risk | L | I | Sev | Mitigation (design reference) | Phase |
|---|---|---|---|---|---|---|
| RISK-PAY01 | **Webhook forgery or unsigned processing.** Parsing JSON before verifying the signature over the raw body. | 2 | 3 | **6 High** | Verify on the raw bytes before parsing. Reject and alert on failure (ADR-008). | 5 |
| RISK-PAY02 | **Duplicate webhook processing** double-issues tickets or ledger rows. | 3 | 3 | **9 Critical** until built | UNIQUE `payment_events.provider_event_id`, transactional apply, idempotent ticket issuance keyed by order item. | 5 |
| RISK-PAY03 | **Duplicate payment.** The customer pays twice for one order. | 2 | 2 | **4 High** | One captured payment per order. The extra capture becomes a reconciliation issue and is auto-refunded. | 5 |
| RISK-PAY04 | **Amount tampering.** Client-supplied prices. | 2 | 3 | **6 High** | Server-computed, frozen totals. Webhook amount must equal the order total. | 5 |
| RISK-PAY05 | **Missed webhook or stale `PENDING_PAYMENT`.** | 3 | 2 | **6 High** | A reconciliation job every 15 minutes, daily settlement reconciliation, alerts. | 5 |
| RISK-PAY06 | **Refund double-execution or over-refund.** | 2 | 3 | **6 High** | Idempotency key, `FOR UPDATE` on the payment, sum of refunds ≤ captured, provider idempotency. | 5 |
| RISK-BKG01 | **Overselling** (same as RISK-T01). | 2 | 3 | **6 High** | Conditional update + CHECK (ADR-009). | 5 |
| RISK-BKG02 | **Hold expiry not running** (Redis down), so inventory stays locked. | 2 | 2 | **4 High** | Lazy expiry on read plus a periodic DB sweep. Redis is never the source of truth. | 5 |
| RISK-BKG03 | **Late capture after hold expiry** with inventory sold out. | 2 | 2 | **4 High** | `PAID_UNFULFILLABLE` state and an automatic refund, with the customer notified. | 5 |
| RISK-QR01 | **Guessable or forgeable ticket IDs** (same as RISK-S10). | 2 | 3 | **6 High** | ≥128-bit random token, stored hashed, no PII. | 5 |
| RISK-QR02 | **Duplicate check-in under concurrent scans.** | 2 | 2 | **4 High** | Conditional status update plus a partial UNIQUE index on `check_ins`. | 6 |
| RISK-QR03 | **Cross-event scanning:** staff validate tickets for events they are not assigned to. | 2 | 2 | **4 High** | EVENT-scoped `checkin.scan`, and the ticket's event must match the scan event. | 6 |
| RISK-QR04 | **Screenshot or shared QR reuse.** | 3 | 1 | **3 Medium** | Single-use check-in. Optional attendee name shown to staff on scan. | 6 |

## 5B. Scalability and performance

| ID | Risk | L | I | Sev | Mitigation | Phase |
|---|---|---|---|---|---|---|
| RISK-SC01 | **Missing indexes for R1 queries** (event search, order history, reconciliation sweeps, audit search). | 2 | 2 | **4 High** | The index plan in `API_AND_DATABASE_PLAN.md` §4. `EXPLAIN` review in migration PRs. Slow-query logging. | 4–10 |
| RISK-SC02 | **`ILIKE '%q%'` search** does not scale. It exists today in vendor search and would be copied into event search. | 2 | 1 | **2 Medium** | PostgreSQL full-text search (`tsvector` + GIN) for events. | 4 |
| RISK-SC03 | **Hot event on-sale spike.** Many concurrent checkouts on one `ticket_inventory` row cause row contention. | 2 | 2 | **4 High** | Short transactions, a conditional single-statement update, a checkout rate limit, and a load test in Phase 11. A virtual queue only if the tests show the need. | 5, 11 |
| RISK-SC04 | **No caching layer.** Public catalogue pages hit the DB on every request. | 2 | 1 | **2 Medium** | Next.js data cache / ISR for event pages, Redis cache for the public lists, CDN for media. | 4 |
| RISK-SC05 | **Work done synchronously in requests** (email sends inside requests today). | 3 | 1 | **3 Medium** | BullMQ queues with an outbox. Email and push are never sent inline. | 1, 9 |
| RISK-SC06 | **Image weight.** A 473 KB logo is served unoptimised. Images are CSS backgrounds that bypass `next/image`. There is no CDN. | 3 | 1 | **3 Medium** | `next/image` with a CDN, responsive sizes, and re-encoding uploads in the media pipeline. | 3, 4 |
| RISK-SC07 | **Mobile performance:** large lists, image decoding, slow networks. | 2 | 1 | **2 Medium** | FlashList or virtualised lists, cached images, TanStack Query retry and offline states, testing on physical low-end Android. | 3–5, 11 |
| RISK-SC08 | **Single VPS capacity** for 4 Node services + nginx (+ Redis or DB if self-hosted). | 2 | 2 | **4 High** | Sizing check in Phase 1. Move the DB and Redis to managed services. Load test in Phase 11. | 1, 11 |
| RISK-SC09 | **DB connection exhaustion** with multiple Node processes. | 2 | 2 | **4 High** | A pooled `DATABASE_URL` (PgBouncer or the managed pooler) and per-service pool limits. | 1 |

## 5C. Track ownership and coordination (D18, 2026-12-18)

Source: `OWNERSHIP_AND_CLEANUP_AUDIT.md`. This track = Admin Panel + Backend API. The Customer/Mobile track owns the website and the mobile app.

| ID | Risk | Evidence | L | I | Sev | Owner | Mitigation | Status |
|---|---|---|---|---|---|---|---|---|
| RISK-G01 | **Unauthorised cross-track change.** This track changes customer web or mobile files again (directly, or through shared root files). | An unapproved Milestone 1.2 moved and edited the whole website locally (audit §2.1) | 2 | 3 | **6 High** | Eng lead (Admin/API) | Ownership boundaries in audit §5. Every PR lists the paths it touches. `git diff --stat` is reviewed against audit §5.3 before every commit. Shared files change additively only (P1-C7). | **Mitigating:** restored from backup and verified (audit §3) |
| RISK-G02 | **Database ownership undefined.** Two tracks need one PostgreSQL schema; the schema and migration history live in the website's `prisma/`. Parallel schemas or migration histories would corrupt `migrate status` or the data. | P1-C5 | 3 | 3 | **9 Critical** | Founder | One schema, one migration history, one named owner (P1-C5). No schema change or migration by this track until it is decided and gate G3 passes. | **Open: founder decision needed before Milestone 1.7 / Phase 2** |
| RISK-G03 | **Shared-dependency drift.** Adding NestJS and admin-web as workspaces hoists new packages into the root `node_modules` and the shared `package-lock.json`. That can change what the website resolves. | The root `package.json` is both the website's manifest and the workspace root (P1-C7) | 2 | 2 | **4 High** | Eng lead (Admin/API) | Pin new tools exactly. Review the lockfile diff in every PR (no version change for packages the website or mobile use). Run the website `build` in every PR's checks. | **Mitigating:** admin-web (D20) added only its workspace link and `prettier@3.10.3`. No existing package changed version (lockfile diff checked by package). Website `build` passes (`npm run verify` 12/12). **apps/api (D21, 2026-12-19):** 107 lockfile entries added, exact pins for the new direct dependencies. No existing entry changed version, source or integrity. 24 existing transitive packages (Express helpers such as `debug`, `iconv-lite`, `side-channel`) lost their `dev` flag because the API needs them at runtime, at the same versions. Website `build` passes (`npm run verify` 16/16). |
| RISK-G04 | **Architecture items orphaned.** Approved items that need customer-web or mobile changes have no owner: the website move, mobile workspace spike, D2 marketplace flags, legacy-route retirement, the XFF fix (RISK-S04). | P1-C3, P1-C4, P1-C6 | 3 | 2 | **6 High** | Founder | Assign each one to the Customer/Mobile track, or explicitly authorise this track for a named change. Until then, this track's Phase 1 exit gate excludes them. | **Open: founder decision needed** |
| RISK-G05 | **Shared contracts broken across tracks.** `@lp/contracts`, `@lp/utils`, `@lp/api-client` and `@lp/brand` are used by mobile and will be used by `apps/api` and admin-web. A change by one track can break the other. | Audit §5.2 | 2 | 2 | **4 High** | Both tracks | Additive changes only. No renames (P1-C1). Both tracks review contract changes. Mobile `typecheck` runs in CI once mobile joins the workspace. | Open |

**Changes to existing risks (D18):**
- **RISK-D03** (migration complexity): the website move is no longer this track's work (P1-C3). For this track the residual risk is the strangler port into `apps/api`, which leaves legacy routes in place.
- **RISK-D08** (marketplace regression): this track no longer touches marketplace code. The restoration preserved it (`npm run verify` 8/8 after cleanup). Flag isolation is P1-C4.
- **RISK-S04** (XFF spoofing): the fix lives in website code. The owner becomes the customer-web owner (P1-C6).
- **RISK-T10** (generated files): still fixed by the retained Milestone 1.1 (P1-C8).

## 6. Top risks requiring founder action now

**Decided on 2026-12-18:** RISK-P01 (D1), RISK-P02 (D2) and RISK-A01 (D3) are closed. RISK-O01 is now *Mitigating*, with read-only diagnosis authorised under D14.

**Still requiring founder action before Phase 1:**

1. **RISK-O01 / RISK-D10** — approve SSH access for server-side read-only diagnosis, then approve or reject the fix plan (`INCIDENT_502_DIAGNOSIS.md`).
2. **RISK-S01** — the missing `.gitignore` on `development` (secrets-commit hazard). This is a Phase 1 step 2 item; meanwhile, never `git add -A` on `development`.
3. ~~RISK-D09~~: closed (D6–D17 decided or deferred, 2026-12-18).
4. **RISK-D01** — timeline re-baseline (D16).
5. **RISK-G02 / RISK-G04 (new, D18)**: decide database ownership (P1-C5) and assign the orphaned customer-web and mobile items (P1-C3, P1-C4, P1-C6).

**These three must be started in parallel:**

- **RISK-E06** — legal review.
- **RISK-E01** — payment onboarding.
- **RISK-E02** — SMS DLT registration.

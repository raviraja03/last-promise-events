# Release 1: outstanding risk register

**Audience:** the founder, deciding which risks block launch and which to accept.
**Scope:** risks still open at the end of Phase 12 for the Admin Panel and API track, plus shared risks that affect its launch. The full history and scoring rules are in `docs/architecture/RISK_REGISTER.md` (Severity = Likelihood × Impact: 7–9 Critical, 4–6 High, 2–3 Medium, 1 Low).
**Prepared:** Phase 12 (D30), 2026-12-22.

Each risk carries one of these launch effects:
- **Blocks launch:** launch cannot happen while it is open.
- **Accept or close:** the founder either closes it or accepts it in writing.
- **Monitor:** acceptable for Release 1; keep watching.

## 1. New in Phase 12

| ID | Risk | L | I | Sev | Mitigation now | Next step | Owner | Launch effect |
|---|---|---|---|---|---|---|---|---|
| RISK-R12-01 | **The deployment has not run on a real server.** The systemd units, nginx (TLS, headers, rate limits, allow-lists), the release, rollback, migration, backup and health-check scripts were written and syntax-checked, but rehearsed only on Windows without systemd or nginx. A mistake would show only at the first deployment. | 2 | 2 | **4 High** | `bash -n` on every script; the safe env-file parser tested; the application side rehearsed end to end; an automatic rollback when the health gate fails | Deploy staging (guide §2–§3), run `nginx -t`, the §5 checks, `shellcheck`, and a deliberate rollback drill | Ops | Blocks launch |
| RISK-R12-02 | **The staging payment simulator is reachable through staging's nginx.** Anyone who knows a staging gateway order ID could mark that staging booking paid. No real money is involved. | 1 | 1 | **1 Low** | Staging only (`APP_ENV=staging`); production config, code and nginx refuse it; staging nginx restricts the host with an allow-list (`lpe-staging-allow.conf`) and rate-limits the route | Keep the allow-list on; never copy the staging server block to production | Ops | Monitor |
| RISK-R12-03 | **An object-storage outage makes uploads fail with 500,** not a clear 503. Readiness reports it correctly (503 naming storage), and reads of existing images fail too. | 2 | 1 | **2 Medium** | Readiness and `healthcheck.sh` alert on it; observed in rehearsal run 1 | Map storage errors to 503 `SERVICE_UNAVAILABLE` in a later phase | Eng lead | Monitor |
| RISK-R12-04 | **No CI gate.** `npm run verify` runs only by hand. The workflow template (`deploy/ci/`) is inactive because it would change the whole repository, which the other developer shares. | 2 | 2 | **4 High** | Verify before every commit; the OpenAPI drift test; the release script builds and validates before switching | Agree with the other developer, then activate the template (checklist item 19) | Founder; both developers | Accept or close |
| RISK-R12-05 | **The rehearsal ran on Node 26, the servers will run Node 24 LTS.** | 1 | 2 | **2 Medium** | The API declares Node ≥ 24.7; `check-env` runs on the target runtime before start | Run the E2E on staging with the server's Node (RISK-T13) | Ops | Monitor |
| RISK-R12-06 | **Customer integration has not started.** UAT-D2 (no public event `id`) shows that a contract gap can stay hidden until a client uses it. More may appear when the website and app integrate. | 2 | 2 | **4 High** | Handover with captured examples; the OpenAPI contract test; additive-only changes within v1 | The customer developer integrates on staging, reporting gaps with request IDs | Customer developer; Eng lead | Blocks launch (for public booking) |
| RISK-R12-07 | **Staff UAT not done.** Workflows are proven by script, not by the people who will use them. | 2 | 2 | **4 High** | 54 scenarios ready (`UAT_REPORT.md`) | Round B on staging | Founder; staff | Blocks launch |
| RISK-R12-08 | **Booking polling can hit nginx's limit.** All `/public/bookings` routes share the checkout zone (30 a minute per IP, burst 20). A buyer polling every 2 s, or the website's server calling for many buyers from one IP, can be refused. | 2 | 1 | **2 Medium** | The handover says to poll every 2–3 s for one minute and treat 429 as "slow down" | Agree the calling pattern with the customer developer; split reads into their own zone if needed | Eng lead; customer developer | Monitor |
| RISK-R12-09 | **Staff sign-in is password only (D31, 2026-12-23).** The founder removed the authenticator-app step in every environment. A stolen password alone gives that staff member's access, Super Admin included. | 2 | 3 | **6 High** | Argon2id, lockout, per-IP throttling, invitation-only accounts, audit log (RISK-S22) | Restore MFA at least for Super Admin, or accept in writing (C10) | Founder | Accept or close |

## 2. Carried over: launch blockers

| ID | Risk | Sev | State at Phase 12 | Owner |
|---|---|---|---|---|
| RISK-E01 | Payment gateway onboarding (D6) | **6 High** | No gateway chosen. Only the test-mode gateway exists. | Founder |
| RISK-E06 | Legal and policy approvals: privacy (DPDP), terms, refund and cancellation, GST treatment | **9 Critical** | Not approved. The CMS can publish the texts. | Founder; legal |
| RISK-PAY06 / D11 | Refund rules, fees and GST (D11) | **High** | Not decided. Refunds are not built; paid bookings cannot be cancelled (409 `REFUND_REQUIRED`). | Founder; CA |
| RISK-G02 / RISK-D04 | Shared database ownership; unknown production migration state | **9 Critical** / **6 High** | Ten additive Release 1 migrations are ready. The production plan needs a read-only status check and the website owner's agreement (guide §6). | Founder; website owner |
| RISK-NS02 / RISK-E03 | No e-mail provider; deliverability unproven | **6 High** | SMTP path proven in rehearsal. No account, no SPF, DKIM or DMARC. | Founder |
| RISK-T04 | No production backup or restore evidence | **6 High** | Scripts written; drill passed on local data | Ops |
| RISK-E05 | Hosting decision and staging environment | **4 High** | No server access; staging DNS not confirmed | Founder |

## 3. Carried over: accept or close before launch

| ID | Risk | Sev | State at Phase 12 | Owner |
|---|---|---|---|---|
| RISK-T06 | Observability | **6 High** | Readiness covers all dependencies; worker health; `healthcheck.sh` alerts. **No external monitor or Sentry.** | Founder; Ops |
| RISK-T05 | Single VPS for every service | **4 High** | systemd restarts, health gate, rollback. Accept for Release 1. | Founder |
| RISK-T13 | Server Node version unverified | **4 High** | `check-env` and the API's engine requirement | Ops |
| RISK-T32 | The customer website may store shifted timestamps (session time zone) | **4 High** | The API pins UTC. Website fix belongs to its owner. | Website owner |
| RISK-QR05 | Network failure at the gate (online-only check-in) | **4 High** | Paper fallback described; needs an event-day runbook and sign-off | Founder |
| RISK-G04 | Items needing customer-web or mobile changes have no owner (including RISK-S04 on the website) | **6 High** | This track's nginx handles its own hosts | Founder |
| RISK-T12 | Storage provider and data residency | **2 Medium** | S3 driver ready; region `ap-south-1` in the template; provider not chosen | Founder |
| RISK-S13 | Admin CSRF token and step-up re-authentication not built | **2 Medium** | `__Host-` SameSite=Strict cookies, Origin checks, nonce CSP | Founder (accept) |

## 4. Monitor (acceptable for Release 1)

| ID | Risk | Sev |
|---|---|---|
| RISK-T29 | In-memory API rate limiter (one instance) | 2 Medium |
| RISK-T30 | No browser E2E of the admin panel (the API-level E2E and admin page checks exist) | 2 Medium |
| RISK-T31 | Prisma CLI advisories in tooling only (4 high, 0 critical) | 2 Medium |
| RISK-E02 / RISK-NS03 | SMS waits for DLT; e-mail carries every Release 1 message | 6 High (not needed for launch) |

## 5. Closed or reduced in Phase 12

| ID | Change |
|---|---|
| RISK-NS01 | **Closed for Release 1.** BullMQ proven on a real Redis with the consumer in the worker. Recheck on the staging Redis. |
| RISK-T16 | **Mitigated in code.** The S3 driver is built and tested live; only the real bucket remains (Security sign-off C4). |
| RISK-T06 | **Reduced.** Dependency-aware readiness, worker health, `healthcheck.sh`. |
| RISK-S04 | **Handled on this track's hosts** by nginx and `TRUST_PROXY=loopback`. Still open for the website. |
| UAT-D1, UAT-D2 | Two High defects found in the rehearsal and fixed with tests (`UAT_REPORT.md` §3). |

## 6. To reach "READY WITH ACCEPTED RISKS"

Close every row marked "Blocks launch" in §1 and §2. Then the founder accepts §3 and §4 in writing, for example by signing `SECURITY_SIGNOFF.md` §1 and the checklist (`LAUNCH_READINESS_CHECKLIST.md` item 22).

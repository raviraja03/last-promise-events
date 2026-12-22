# Release 1: UAT report

**Audience:** the founder and the admin staff who will accept Release 1.
**Scope:** the Admin Panel and API. Customer website and mobile acceptance belongs to their developer.
**Prepared:** Phase 12 (D30), 2026-12-22.

## 1. Status

| Round | Environment | Who | State |
|---|---|---|---|
| A. Engineering rehearsal | Production-like local rehearsal (`STAGING_DEPLOYMENT_REPORT.md` §3) | Automated E2E (`apps/api/scripts/staging/e2e.mjs`) | **Done.** 78 passed, 0 failed, 1 skipped (run 4). 2 defects found and fixed. |
| B. Staff UAT | Real staging | Founder and admin staff, one per role | **Not started.** Needs the staging server and DNS (checklist items 9 and 10). |

Round A **does not replace** staff acceptance. It proves the workflows work end to end with real dependencies. Round B proves they fit the way the team works. Staff use the same scenarios below and fill in the "Staff UAT" column.

Severity scale for defects:
- **Critical:** money, security or data loss; blocks launch.
- **High:** a workflow is blocked or wrong.
- **Medium:** a workaround exists.
- **Low:** cosmetic.

## 2. Scenarios and results

"Actual (rehearsal)" is the observed behaviour in E2E run 4 on 2026-12-22, unless the row says otherwise. Evidence: `docs/release-1/evidence/E2E_REHEARSAL_2026-12-22.md`. Owners are proposed:
- the **Eng lead** owns software defects;
- the **Founder** owns policy and staff decisions;
- **Ops** is whoever runs the servers.

| # | Area | Scenario | Expected result | Actual (rehearsal) | Result | Defect / severity | Owner | Resolution | Staff UAT |
|---|---|---|---|---|---|---|---|---|---|
| 1 | Platform | Liveness and readiness | 200; readiness lists database, Redis, storage | As expected | PASS | — | Ops | — | Pending |
| 2 | Platform | Readiness with object storage down | 503 naming storage; recovers without restart | As expected (rehearsal start-up) | PASS | — | Ops | — | Pending |
| 3 | Platform | Swagger, dev outbox | 404 on staging and production | As expected | PASS | — | Eng lead | — | Pending |
| 4 | Staff login | Unknown e-mail, wrong password | Both 401 `INVALID_CREDENTIALS`; no hint which | As expected | PASS | — | Eng lead | — | Pending |
| 5 | Staff login | Malformed input | 422 with field errors | As expected | PASS | — | Eng lead | — | Pending |
| 6 | Staff login | Staff routes without a session | 401 `UNAUTHENTICATED` | As expected | PASS | — | Eng lead | — | Pending |
| 7 | MFA | Super Admin signs in with password then TOTP | Signed in | As expected | PASS | — | Eng lead | — | Pending |
| 8 | MFA | Wrong TOTP code | 401; right code accepted | As expected | PASS | — | Eng lead | — | Pending |
| 9 | MFA | Recovery code | Works once, then refused | As expected | PASS | — | Eng lead | — | Pending |
| 10 | MFA | Replay an old refresh token after 10 s | Session revoked | As expected | PASS | — | Eng lead | — | Pending |
| 11 | RBAC | Create one role per job; invite five staff; each accepts, sets a password, enrols MFA | All five active with exactly their grants | As expected | PASS | — | Founder (role matrix, D9) | — | Pending |
| 12 | RBAC | Invitation link used twice | Second use refused | As expected | PASS | — | Eng lead | — | Pending |
| 13 | RBAC | A role calls an API it does not hold | 403, independent of the website | As expected | PASS | — | Eng lead | — | Pending |
| 14 | RBAC | Admin page outside a role (box office → reports) | Refused | As expected | PASS | — | Eng lead | — | Pending |
| 15 | Events | Create city, category, venue; upload cover to object storage | Created; image reads back | As expected | PASS | — | Eng lead | — | Pending |
| 16 | Events | Upload a non-image; event ending before it starts | 422 each | As expected | PASS | — | Eng lead | — | Pending |
| 17 | Events | Submit an incomplete event | Refused with the missing items listed | As expected | PASS | — | Eng lead | — | Pending |
| 18 | Events | Submit, review, publish | Published; on the public API; drafts are not | As expected | PASS | — | Eng lead | — | Pending |
| 19 | Events | Publish with a stale version; publish without `events.publish` | 409; 403 | As expected | PASS | — | Eng lead | — | Pending |
| 20 | Enquiries | Phone enquiry without consent | 422 on consent | As expected | PASS | — | Eng lead | — | Pending |
| 21 | Enquiries | Record, then NEW → CONTACTED → QUALIFIED; stale move | Moves recorded; stale move 409; dashboard counts it | As expected | PASS | — | Eng lead | — | Pending |
| 22 | CRM | Convert enquiry to lead; move through the pipeline; requirement; proposal draft | Done; history kept | As expected | PASS | — | Eng lead | — | Pending |
| 23 | CRM | Move to LOST without a reason | 422 | As expected | PASS | — | Eng lead | — | Pending |
| 24 | Booking | No `Idempotency-Key`; over the per-order limit | 400; 422 | As expected | PASS | — | Eng lead | — | Pending |
| 25 | Booking | Hold 2 seats; retry with the same key | One booking, `PENDING_PAYMENT`; same booking returned | As expected | PASS | — | Eng lead | — | Pending |
| 26 | Booking | Last seat bought twice | One succeeds; the other 409 `SOLD_OUT` | As expected | PASS | — | Eng lead | — | Pending |
| 27 | Booking | Buyer cancels an unpaid booking | Cancelled; seat back on sale | As expected | PASS | — | Eng lead | — | Pending |
| 28 | Booking | Wrong booking token | 404 | As expected | PASS | — | Eng lead | — | Pending |
| 29 | Booking | Box office books for a buyer | Booked | As expected | PASS | — | Eng lead | — | Pending |
| 30 | Booking | Staff search a booking by reference | That booking only | **Run 3: other bookings matched** (phone digits) | PASS after fix | **UAT-D1, High** | Eng lead | **Fixed** in Phase 12; regression test; run 4 PASS | Pending |
| 31 | Booking | Customer site books from the public API alone | Event `id` available publicly | **Not possible before the fix** (no `id` in public event views) | PASS after fix | **UAT-D2, High** | Eng lead | **Fixed** (additive); test; handover §6 | Customer developer |
| 32 | Payment | Payment fails | `PAYMENT_FAILED`; retry possible | As expected | PASS | — | Eng lead | — | Pending |
| 33 | Payment | Forged webhook | Refused; nothing changes | As expected | PASS | — | Eng lead | — | Pending |
| 34 | Payment | Retry and pay (test mode) | Captured; booking `CONFIRMED` | As expected | PASS | — | Eng lead | — | Pending |
| 35 | Payment | Finance view; gateway event log; reconciliation | Visible; reconciliation runs | As expected | PASS | — | Eng lead | — | Pending |
| 36 | Payment | **Real gateway** | Live payments | **Not built** (D6 open) | NOT RUN | Launch blocker | Founder | Choose gateway (D6) | — |
| 37 | Refund | Cancel a paid booking | 409 `REFUND_REQUIRED` | As expected | PASS | — | Eng lead | — | Pending |
| 38 | Refund | **Refund processing** | Refund, e-mail, reports | **Not built** (D11, D25) | SKIP | Launch blocker | Founder / CA | Decide D11, then build | — |
| 39 | Tickets | Confirmed booking | One ticket per seat, each with its own QR | As expected | PASS | — | Eng lead | — | Pending |
| 40 | Tickets | Tickets without the booking token | 404 | As expected | PASS | — | Eng lead | — | Pending |
| 41 | Tickets | Box office lists tickets and views a QR | Allowed and audited | As expected | PASS | — | Eng lead | — | Pending |
| 42 | Check-in | Valid QR; same QR again; tampered QR | `ADMITTED` once; `DUPLICATE`; `INVALID` | As expected | PASS | — | Eng lead | — | Pending (on phones at a gate) |
| 43 | Check-in | Manual entry by ticket number | `ADMITTED` | As expected | PASS | — | Eng lead | — | Pending |
| 44 | Check-in | Attendance; scan without `checkin.scan` | 2 admitted; 403 | As expected | PASS | — | Eng lead | — | Pending |
| 45 | Notifications | Booking confirmed, payment captured, tickets delivered | Three e-mails via the worker and SMTP; tickets attached | As expected (2 attachments) | PASS | — | Eng lead | — | Pending (real provider) |
| 46 | Notifications | Delivery log; template preview with an unknown variable; monitoring | `SENT`; problem reported; monitoring answers | As expected | PASS | — | Eng lead | — | Pending |
| 47 | Support | Contact form with missing fields | 422 | As expected | PASS | — | Eng lead | — | Pending |
| 48 | Support | Raise, note, reply, read with token, resolve | Receipt, reply and resolution e-mails; internal notes never shown | As expected | PASS | — | Eng lead | — | Pending |
| 49 | Reports | Dashboard and bookings report | Include today's booking | As expected | PASS | — | Eng lead | — | Pending |
| 50 | Reports | Finance report | Refunds named "not recorded"; no invented figures | As expected | PASS | — | Founder / CA | Real figures after D11 | Pending |
| 51 | Reports | CSV export; range over 366 days | No customer contact details; 422 | As expected | PASS | — | Eng lead | — | Pending |
| 52 | Audit | Audit log | Records publishing and RBAC changes | As expected | PASS | — | Eng lead | — | Pending |
| 53 | Admin website | Sign-in page; no session; live data | Nonce CSP, `no-store`; redirect; pages render | As expected | PASS | — | Eng lead | — | Pending |
| 54 | Sign-out | Sign out | Session revoked at once | As expected | PASS | — | Eng lead | — | Pending |

## 3. Defect log

| ID | Found | Summary | Severity | Owner | Status |
|---|---|---|---|---|---|
| UAT-D1 | Run 3, 2026-12-22 | Staff booking search matched phone digits inside a reference, returning unrelated bookings | High | Eng lead | **Fixed and retested** (run 4; `bookings-payments.test.ts`) |
| UAT-D2 | Handover review, 2026-12-22 | Public event views lacked the `id` needed to book | High | Eng lead | **Fixed and tested** (`catalogue-cms.test.ts`); customer developer informed by the handover |

There are no open defects from round A. Script issues found during runs 1–3 were E2E script bugs, not product defects. They are listed in `STAGING_DEPLOYMENT_REPORT.md` §5.1.

## 4. Staff UAT plan (round B)

1. Staging is deployed (guide §2–§3), and the E2E passes there.
2. The founder creates one account per Release 1 role from the approved matrix (D9). Each person signs in, enrols MFA and works through the rows for their role:

   | Role | Rows |
   |---|---|
   | Event manager | 15–19 |
   | Sales | 20–23 |
   | Box office | 24–29, 39–44 |
   | Finance | 32–38, 49–51 |
   | Support | 47–48 |
   | Super Admin | everything else |

3. Each tester fills in "Staff UAT" with PASS, FAIL (plus a short note), or "not my role". A FAIL becomes a defect row with a severity.
4. The gate check-in rows (42–44) are run on staff phones at a test gate, including the paper fallback (RISK-QR05).
5. The founder signs off when every row is PASS, or is FAIL with an accepted, written workaround.

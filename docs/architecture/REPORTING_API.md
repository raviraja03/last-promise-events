# Reporting API, dashboard and exports (Phase 10, D28)

Status: built on branch `release-1/phase-10-reporting`, tested on local PGlite only. Read-only: no report changes a record. Decisions: [DECISION_LOG.md](DECISION_LOG.md) §13 (D28, D28.1 to D28.10).

## 1. What it is

- **Reporting API** in `apps/api/src/modules/reports/`: the dashboard and five report areas (events, bookings, finance, CRM, operations), plus ten CSV exports.
- **Admin pages** in `apps/admin-web`:
  - the dashboard at `/` (KPI cards and charts);
  - `/reports/events`, `/reports/bookings`, `/reports/finance`, `/reports/crm`, `/reports/operations`;
  - `/reports/exports`, with the download proxy at `/reports/download/<report>`.
- **Data source:** fourteen read-only SQL views (`report_*`, migration `20261227090000_reporting_views`). Every figure is computed live in PostgreSQL. Nothing is cached or pre-summarised.

## 2. Routes

All routes are under `/api/v1/admin/reports` and are `GET` only. Every route takes `from` and `to` (YYYY-MM-DD, India Standard Time, inclusive). The event and booking routes also take `eventId`.

| Route | Permission | Scope | Returns |
|---|---|---|---|
| `access` | `reports.read` | – | Which areas and exports the caller may use, and the events in their scope (for the filters) |
| `dashboard` | `reports.read` | Event scope; sections by access | KPI figures and daily series. A section the caller may not see is `null`. |
| `events?page&pageSize` | `reports.read` | Event scope | Events starting in the range, paginated, with totals |
| `bookings` | `reports.read` | Event scope | Created, conversion, by status and channel, confirmed, cancelled, daily trend |
| `finance` | `reports.read` + `payments.read` | Event scope | Recorded facts (section 4) |
| `crm` | `reports.read` at GLOBAL | – | Enquiries, leads, pipeline, follow-ups, executives |
| `operations` | `reports.read` at GLOBAL | – | Tasks, budgets, expenses, incidents; staff activity with `audit.read` |
| `exports/:report` | `reports.read` + `reports.export` | Both scopes | A CSV file (section 6) |

**Ranges and errors:**
- With no range, a report covers the last 30 days. The events report covers 30 days back to 90 days ahead.
- A range over 366 days, or a `from` after `to`, is refused with **422** `VALIDATION_FAILED`.
- An `eventId` outside the caller's scope is a **404**.
- A missing area permission is a **403**.

**Rate limits:** 60 report requests and 10 exports per minute.

## 3. Calculations

Every count and sum is grouped in SQL over the views. "In the range" means from the start of `from` up to, but not including, the start of the day after `to`, both in IST. A rate is a share between 0 and 1, rounded to four places. It is `null` (shown as "n/a") when there is nothing to divide by.

| Figure | Definition |
|---|---|
| Bookings created | Orders with `created_at` in the range |
| Conversion | Created orders that were ever confirmed (`first_confirmed_at` set) ÷ created orders |
| Confirmed in range | Orders whose first confirmation is in the range, including any cancelled since |
| Cancelled in range | Orders with status CANCELLED and `cancelled_at` in the range. "After confirmation" means they had been confirmed. |
| Daily trend | Per IST day: created (by creation), confirmed (by first confirmation), cancelled (by cancellation). Zero-filled. |
| Capacity, sold, held | Sum of the event's ticket types: `capacity`, `sold_count`, `held_count`. These are the inventory counters, as of now. |
| Sell-through | Sold ÷ capacity |
| Attendance | Tickets checked in ÷ (tickets issued − tickets cancelled), over the event's whole life |
| Event's confirmed bookings, cancellations | Over the event's whole life. The range picks events by their start time. |
| Win rate | Leads now WON ÷ (WON + LOST), among leads created in the range |
| Enquiry conversion | Enquiries created in the range that are linked to a lead ÷ those enquiries |
| Pipeline | Open leads today (NEW to NEGOTIATION), whatever their creation date, with the sum of the budgets staff estimated. This is not revenue. |
| Follow-ups | Due in the range. On time: done at or before the due time. Late: done after it. Overdue: still open and past due. |
| Tasks | Due in the range. Completion = done ÷ (due − cancelled). Tasks without a due date are not counted. |
| Budget used | Recorded (non-void) expenses on the project, any date ÷ the sum of its budget-line estimates. Covers projects starting in the range, or created in it when they have no start date. |
| Expenses by category | Recorded expenses with `incurred_on` within the range's dates |
| Mean time to resolve | Average of (resolved − occurred) in hours, for incidents that occurred in the range and are resolved |
| Staff activity | Audit log entries in the range, per staff member and per action |

**Verification:** `apps/api/test/reports.test.ts` seeds records with fixed November 2026 timestamps. It checks every figure by hand and several against direct counts on the base tables. These include an order created at 19:00 UTC, which belongs to the next IST day.

## 4. Finance: recorded facts only (D28.2)

| Shown | Source |
|---|---|
| Gross captured | Sum of captured payments, by capture day |
| Collection | Payments started in the range, and how many of those were captured |
| Amounts recorded on bookings | Subtotal, booking fee, GST and total on bookings first confirmed in the range. Prices are provisional, and GST is recorded as zero until D11. |
| Settlement check | Captured money split by the booking's status (confirmed, cancelled, unfulfillable) |
| Reconciliation issues | Opened, resolved and open now, by kind. Needs GLOBAL scope and no event filter, because not every issue belongs to an event. |
| **Not recorded** | Refunds (D11), gateway fees (D6), provider settlements (D6), net revenue (D6, D11 and the CA's review). These are shown as text, never as zero. |

## 5. Who sees what (D28.7)

- **Event, booking and dashboard figures:** follow `reports.read`'s scope. A CITY grant sees its cities' events; an EVENT grant sees its events.
- **CRM and operations:** these records are not tied to catalogue events, so their reports need `reports.read` at GLOBAL.
- **Money:** only with `payments.read`. This covers the finance report, events' gross captured column, the dashboard's revenue section and the bookings export's amount columns.
- **Staff activity:** only with `audit.read`.

The admin pages hide what the caller cannot open, but the API enforces all of this independently.

The draft role matrix proposes grants for Admin, Event Manager (CITY), Sales Manager, Finance Manager and Marketing Manager (read only). No grants are applied until D9 is approved.

## 6. Exports (D28.6)

| Export | Rows | Range applies to | Access |
|---|---|---|---|
| `events` | One per event | Event start | Event scope (gross column with `payments.read`) |
| `bookings` | One per booking | Creation | Event scope (amount columns with `payments.read`) |
| `payments` | One per payment | Start | Event scope + `payments.read` |
| `tickets` | One per ticket | Issue | Event scope |
| `leads` | One per lead | Creation | GLOBAL |
| `follow-ups` | One per follow-up | Due time | GLOBAL |
| `tasks` | One per task | Due time | GLOBAL |
| `expenses` | One per expense | Incurred date | GLOBAL |
| `incidents` | One per incident | Occurrence | GLOBAL |
| `staff-activity` | One per audit entry | Time | GLOBAL + `audit.read` |

How an export is produced:
1. The row count is checked first. More than **50,000** rows is refused with 422, asking for a narrower range.
2. The export is audited (`report.exported`, with the report, range, event, row count and whether amounts were included) before any row is sent.
3. Rows stream in keyset pages of 1,000, ordered by the range column and ID.

**File format:**
- UTF-8 with a byte-order mark, CRLF line endings, RFC 4180 quoting.
- Times are `YYYY-MM-DD HH:MI` in IST. Amounts are rupees with two decimals, computed exactly from paise.
- A text cell starting with `=`, `+`, `-`, `@`, a tab or a carriage return gets a leading apostrophe, so a spreadsheet does not run it as a formula.

**What no export contains:**
- buyers' or customers' names, e-mails or phones, and ticket holder names;
- QR tokens and provider payment IDs;
- staff e-mails;
- staff-written titles, notes, descriptions or resolutions.

Staff names (assignee, actor, "booked by") are included.

The admin-web route `/reports/download/<report>` forwards only `from`, `to` and `eventId`, plus the caller's bearer token. It passes through only a `text/csv` response, adds `Cache-Control: private, no-store`, `nosniff` and `default-src 'none'`, and turns API errors into a short plain-text explanation.

## 7. Database objects

**Indexes (all `CREATE INDEX`, additive):**
- `payments_status_captured_idx` (status, captured_at)
- `ticket_orders_confirmed_idx` (confirmed_at)
- `ticket_orders_cancelled_idx` (cancelled_at)
- `crm_leads_created_idx` (created_at)
- `crm_follow_ups_due_idx` (due_at)
- `project_tasks_due_idx` (due_at)
- `project_incidents_occurred_idx` (occurred_at)

On a large production database, build each index with `CREATE INDEX CONCURRENTLY`, then mark the migration applied.

**Views:**
- `report_staff`
- `report_event_inventory`
- `report_ticket_orders`, which adds `first_confirmed_at` from `ticket_order_status_history`
- `report_payments`
- `report_tickets`
- `report_reconciliation_issues`
- `report_enquiries`, which reads the website's `event_enquiries`: reference, status, category, source and creation time only
- `report_crm_leads`
- `report_follow_ups`
- `report_project_budgets`
- `report_project_tasks`
- `report_project_expenses`
- `report_project_incidents`
- `report_staff_activity`

A test lists the views' columns through `information_schema` and fails if any looks like contact data or free text.

## 8. Security review

| Concern | How it is handled |
|---|---|
| Permission bypass | Every route declares its permissions. The service checks the area's extra permission and GLOBAL scope, and applies scope filters inside the SQL. Exports apply both the read and the export scope. Tested with CITY-scoped, finance, read-only and no-grant users. |
| SQL injection | All values are bind parameters (`Prisma.sql`). The only raw fragments are fixed column names, checked against `^[a-z_]+(\.[a-z_]+)?$`. |
| Customer data exposure | The views exclude contact data and free text. Exports carry references, statuses, times, amounts (with `payments.read`) and staff names only. |
| Spreadsheet formula injection | The leading-apostrophe guard on every text cell. Tested with an event titled `=Pune Live` and a vendor `=SUM(A1)`. |
| Exfiltration at scale | High-risk export permission, 10 exports a minute, at most 50,000 rows a file, every export audited before streaming (RISK-RP02). |
| Memory and load | Grouped rows only. Exports stream by keyset. Ranges are capped at 366 days. Tested with 50,001 rows (RISK-RP01). |
| Financial misstatement | No net or derived accounting figure. Missing facts are named; there is a test-mode warning (RISK-RP03). |
| Historical records | Read-only: the module writes only audit entries. |

## 9. Open items

- Founder questions 19 to 21 in [RBAC_DRAFT_ROLE_MATRIX.md](RBAC_DRAFT_ROLE_MATRIX.md): who exports, whether Admins see finance, whether Viewers see the dashboard.
- **D6 and D11:** refunds, gateway fees, settlements, GST treatment and net revenue.
- Measure report timings on a production-sized copy before launch (RISK-RP01).

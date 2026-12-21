# Tickets and check-in API (Phase 8, D26)

This is the reference for the issued-ticket, QR code and gate check-in routes added in Phase 8. General conventions are in `API_DEVELOPMENT_GUIDE.md`: envelopes, error codes, pagination, validation and authentication. Bookings are in `BOOKINGS_PAYMENTS_API.md`. Decisions and their reasons are in `DECISION_LOG.md` §11 (D26).

**Founder answers (2026-12-21):**

- **Devices (D10):** staff phones, online only. Staff use the admin panel in the phone's browser, with the camera and manual entry. Every scan is checked live against the API. If the network fails, the gate falls back to paper.
- **Tickets:** one per seat, issued when the booking is confirmed. Each carries the buyer's name. Transfers are not allowed. Staff can reissue a ticket, which voids its old QR code.
- **QR codes** hold only an opaque token.
- **Cancellation** voids the ticket. No money moves and the seat is not returned to sale.
- **Gate window:** check-in opens 4 hours before the start and closes at the end. An Event Manager (or anyone holding `checkin.undo`) can undo an admission, with a reason.

**Not included:**

- Offline check-in (not approved)
- Transfers and attendee names
- Buyer e-mails with tickets (D7)
- Wallet passes
- Refunds (D11)
- Customer-web or mobile screens: buyers reach their tickets through the booking-token API route only, and showing them on the website is the website owner's work.

## 1. How it works

1. **Issue.** When a booking becomes `CONFIRMED` (a captured payment, or a free complimentary booking), the API issues one ticket per seat **in the same transaction**. Issuing is idempotent: a replayed webhook or a reconciliation finds the tickets already there.
   - Ticket numbers are the booking reference plus the seat, for example `LPB-7K3M9QXT-01`.
2. **QR code.** The code holds `LPT1.` followed by 43 base64url characters.
   - The token is HMAC-SHA256(`TICKET_QR_SECRET`, `ticket id:version`): 256 bits, unguessable without the secret, and never stored.
   - The database keeps only SHA-256(token), with a unique index.
   - The code contains no name, e-mail, event or booking data.
3. **Buyer.** `GET /api/v1/public/bookings/{reference}/tickets` with the booking's `X-Booking-Token` returns the tickets with their QR payloads and SVG images. A cancelled ticket has no QR code.
4. **Gate.** Staff open the scanner for an event they are assigned to. Each scan, or typed ticket number, goes to the API, which answers with one verdict and logs it:

| Order | Check | Result | Admit |
|---|---|---|---|
| 1 | Not a ticket (bad format, unknown token, unknown number, old reissued code) | `INVALID` | No |
| 2 | The ticket is for another event (no ticket details are returned) | `WRONG_EVENT` | No |
| 3 | The ticket was cancelled | `CANCELLED` | No |
| 4 | Earlier than 4 hours before the start | `NOT_OPEN` | No |
| 5 | The event has ended, or is not published | `CLOSED` | No |
| 6 | Already checked in (shows when and by whom) | `DUPLICATE` | No |
| 7 | Otherwise | `ADMITTED` | **Yes** |

5. **Admission is single-use.** A conditional update (`VALID → CHECKED_IN`) and a partial unique index (one live `ADMITTED` row per ticket) make sure that, of any number of simultaneous scans, exactly one admits. The others are logged as `DUPLICATE`.
6. **Undo.** A wrongly admitted guest's check-in can be undone with a reason (`checkin.undo`, high risk, audited). The ticket becomes `VALID` again and the log keeps both rows.

| Ticket status | Meaning | Can change to |
|---|---|---|
| `VALID` | Issued, not yet used | `CHECKED_IN` (scan), `CANCELLED` (staff) |
| `CHECKED_IN` | Admitted once | `VALID` (undo only) |
| `CANCELLED` | Void; never admits | (final) |

## 2. Routes

### 2.1 Buyer (public, no staff session)

| Method and path | What it does |
|---|---|
| `GET /api/v1/public/bookings/{reference}/tickets` | `X-Booking-Token` required (a wrong token answers 404, like an unknown booking). Returns `{status, tickets[]}`. Each ticket has its number, ticket type, holder name, status, check-in time and `qr` (`{payload, svg}`, or null when cancelled). Empty until the booking is confirmed. Limited to 60 requests a minute. |

### 2.2 Staff: tickets

| Method and path | Permission | What it does |
|---|---|---|
| `GET /api/v1/admin/tickets` | `tickets.read` | Lists tickets in the caller's event scope, filtered by `q` (number prefix, booking reference or holder name), `eventId`, `orderId` and `status`. Paged. |
| `GET /api/v1/admin/tickets/{id}` | `tickets.read` | Ticket detail with its check-in history at its own event. |
| `GET /api/v1/admin/tickets/{id}/qr` | `tickets.qr.view` (high) | The QR payload and SVG, for handing the ticket over in person. **Every call is audited** (`ticket.qr_viewed`). 409 for a cancelled ticket. |
| `POST /api/v1/admin/tickets/{id}/cancel` | `tickets.cancel` (high) | `{reason, version}`. `VALID` only. The ticket never admits again. No refund, and the seat stays sold. Audited. |
| `POST /api/v1/admin/tickets/{id}/reissue` | `tickets.cancel` (high) | `{reason, version}`. `VALID` only. Issues a new token and voids the old code at once. Audited. |

### 2.3 Staff: check-in

| Method and path | Permission | What it does |
|---|---|---|
| `GET /api/v1/admin/check-in/events` | `checkin.scan` or `checkin.read` | Events in scope whose gate is open or opens within a day, with the gate state and the issued and checked-in counts. |
| `POST /api/v1/admin/check-in/events/{eventId}/scan` | `checkin.scan` | `{code, method}`, where `method` is `SCAN` (a QR payload, the default) or `MANUAL` (a ticket number). Returns `{result, admit, message, ticket}`. A refusal is still `200`: the verdict is the answer. An event outside the caller's scope answers 404. Limited to 120 requests a minute. |
| `GET /api/v1/admin/check-in/events/{eventId}/attendance` | `checkin.read` | Attendance totals, by ticket type, arrivals by hour, scans by result, and admissions by staff member. |
| `GET /api/v1/admin/check-in/events/{eventId}/log` | `checkin.read` | Every scan, newest first. Filter by `result` and `staffId`. A scan of another event's ticket shows no ticket details. Paged. |
| `GET /api/v1/admin/check-in/reports` | `checkin.read` | Events in scope that have tickets, latest first, with counts. |
| `POST /api/v1/admin/check-in/entries/{id}/undo` | `checkin.undo` (high) | `{reason}`. Undoes a live admission. Audited. |

All six keys can be granted at GLOBAL, CITY or EVENT scope. The scope always refers to the **ticket's event**: a scanner at one event cannot check tickets for another, and an out-of-scope ticket or event answers 404.

### 2.4 Changes to bookings

- **Staff booking detail** (`GET /admin/bookings/{id}`) gains `tickets` (number, type, status). It is null when the caller lacks `tickets.read` for the event.
- **Cancelling a free (complimentary) confirmed booking** cancels its tickets in the same transaction. If any ticket was already used at the gate, the cancellation is refused with 409 `CONFLICT` (`TICKETS_USED`).
- **Paid bookings** still cannot be cancelled until refunds exist (D11).

## 3. Admin panel

| Screen | Path | Permission |
|---|---|---|
| Issued tickets (list, filters) | `/tickets` | `tickets.read` |
| Ticket detail (history, cancel, reissue, undo) | `/tickets/{id}` | `tickets.read`; the actions need their own keys |
| QR display | `/tickets/{id}/qr` | `tickets.qr.view` (opening the page is the audited view) |
| Check-in dashboard (gates open today) | `/check-in` | `checkin.scan` or `checkin.read` |
| Gate scanner | `/check-in/{eventId}` | `checkin.scan` |
| Attendance dashboard and check-in log, with undo | `/check-in/{eventId}/attendance` | `checkin.read` (undo: `checkin.undo`) |
| Event check-in reports | `/check-in/reports` | `checkin.read` |
| Booking detail: issued tickets | `/bookings/{id}` | `bookings.read` plus `tickets.read` |

**The scanner:**

- It uses the phone's rear camera (`getUserMedia`) and decodes QR codes in the browser with `jsqr`. Only the decoded text is sent to the API; no image leaves the phone.
- The same code held in front of the camera is sent once every 4 seconds at most. Scanning pauses while a verdict is on screen.
- A typed ticket number works the same way.
- Green means admit; anything else means do not admit.
- The page needs HTTPS for camera access. The admin panel's `Permissions-Policy` allows the camera for its own origin only (`camera=(self)`).
- **No offline mode.** If the network fails, the scanner says so and staff switch to the paper process below.

**Paper fallback (operational, not software):** before the gate opens, the Event Manager prints the event's ticket list (from `/tickets?eventId=…`). If the network fails, staff tick names off on paper. When the network returns, they type the numbers of ticked tickets into the scanner, which logs them as `MANUAL` admissions. A ticket ticked on paper and also scanned elsewhere shows up as `DUPLICATE` at that point. **This process needs the founder's sign-off and an event-day runbook** (RISK-QR05).

## 4. Configuration

| Variable | Default | Notes |
|---|---|---|
| `TICKET_QR_SECRET` | A random per-process value (warns at start-up) | At least 32 characters. **Required in production.** Changing it invalidates every issued QR code, so it is never rotated casually (RISK-QR06). |

## 5. Tables

These were added by migration `20261224090000_tickets_checkin`. It is additive only and has been applied to local PGlite test databases only.

| Table | What it holds |
|---|---|
| `tickets` | One row per seat. Holds the number (unique), the booking and its reference, the event, the ticket type and its name, and the holder (the buyer's name). Also holds the status, `token_hash` (unique), `token_version`, the check-in and cancellation fields, and a version. Foreign keys go to `ticket_orders`, `catalogue_events` and `ticket_types`. |
| `check_ins` | Every scan. Holds the ticket (null for `INVALID`), the event, the staff member, the result, the method, the undo fields and the time. A partial unique index allows one live `ADMITTED` row per ticket. |

CHECK constraints enforce:

- every status, result and method
- the ticket-number format, and that each number starts with its booking reference
- the hash format
- that each timestamp matches its status (checked in ⇔ time and staff; cancelled ⇔ time and reason)
- that `INVALID` ⇔ no ticket
- that undo applies only to an admission, with all of its fields set together

## 6. Security review (Phase 8)

Checked against the Phase 8 prompt and RISK-QR01 to QR04. Each point is covered by `apps/api/test/tickets-checkin.test.ts` unless marked otherwise.

| Area | Finding | Status |
|---|---|---|
| QR guessing | The token is 256 bits (HMAC-SHA256 under a dedicated secret), checked by its hash. Random, truncated and altered codes return `INVALID` (tested). Scans are rate-limited per client, and every refusal is logged and counted on the attendance dashboard. | Pass |
| Personal data in QR codes | The payload is `LPT1.` plus the token only (tested: no name, e-mail, reference or ID). | Pass |
| Stolen database | Only token hashes are stored, so a database copy yields no working QR codes. The secret lives in configuration, not the database. | Pass |
| Stolen secret | Anyone holding `TICKET_QR_SECRET` **and** ticket IDs could compute valid codes. This is the trade-off for being able to show the buyer their code again without storing it. The secret must be held like `STAFF_AUTH_SECRET` (RISK-QR06). | Accepted, flagged (D26.1) |
| Duplicate scanning | A conditional update plus a partial unique index: 10 parallel scans of one ticket admit exactly once, and the other nine are `DUPLICATE` (tested; PGlite only, RISK-T24). | Pass, with RISK-T24 open |
| Unauthorized event access | Scanning needs `checkin.scan` for the scanned event. An out-of-scope event answers 404 (tested with an EVENT-scoped scanner). A ticket for another event is `WRONG_EVENT`, with no details returned, in the scan reply or the log. | Pass |
| Cancelled-ticket reuse | A cancelled ticket returns `CANCELLED` (tested). A reissued ticket's old code returns `INVALID` (tested). Cancelling a free booking cancels its tickets, and is refused if any ticket was used (tested). | Pass |
| Unauthorized cancellation | Cancel and reissue need `tickets.cancel` (high) for the ticket's event, a reason and the current version. Undo needs `checkin.undo` (high). A scanner-only role gets 403 for each (tested). All are audited. | Pass |
| QR display | Needs `tickets.qr.view` (high), separate from `tickets.read`, and every view is audited (tested). The admin page shows the SVG through `<img>` after checking it against the exact shape the API renders. It is never inserted as HTML. | Pass |
| Gate window | Before the window → `NOT_OPEN`; after the end or unpublished → `CLOSED` (tested). The server's clock decides, never the phone's. | Pass |
| Camera | Allowed for the admin origin only. Frames are refused. The decoded text is the only thing sent. | Pass |
| Audit trail | Cancel, reissue, QR view and undo are audited, and audit rows hold no token, payload or hash (tested). | Pass |
| Not yet covered | Offline check-in, real-Postgres race tests, secret rotation with a grace period, buyer delivery by e-mail (D7), the event-day runbook and paper fallback. | Later (RISK-QR05, QR06, T24) |

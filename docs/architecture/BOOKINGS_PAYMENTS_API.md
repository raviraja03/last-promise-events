# Ticket bookings and payments API (Phase 7, D25)

This is the reference for the booking, seat-hold and payment routes added in Phase 7. General conventions are in `API_DEVELOPMENT_GUIDE.md`: envelopes, error codes, pagination, validation and authentication. Decisions and their reasons are in `DECISION_LOG.md` §10 (D25).

**Test mode only.** The payment gateway (D6) and fees, GST and refunds (D11, which needs a CA review) are not decided. By founder instruction this phase uses a **fake gateway**, totals are **base ticket prices** with fee and GST recorded as zero and marked provisional, and there are **no refunds**. Production refuses to start with the fake gateway, so nothing here can take real money.

**Not included:** a real gateway (Razorpay), fees, GST, refunds, coupons, buyer e-mails and customer accounts (D8).

**Since Phase 8 (D26):** a confirmed booking issues one ticket per seat in the same transaction, and buyers fetch them with `GET /public/bookings/{reference}/tickets`. Cancelling a free booking cancels its tickets, and is refused once one has been used. The staff booking detail lists the tickets. See `TICKETING_CHECKIN_API.md`.

**Since Phase 9 (D27):** confirming a booking e-mails the buyer a confirmation, the tickets (one QR code per ticket attached) and, when paid, a payment receipt; cancelling e-mails a cancellation. The messages are queued in the booking's transaction. A new reconciliation issue alerts `NOTIFICATION_OPS_EMAIL`. Buyers can raise a support request from their booking link. See `NOTIFICATIONS_SUPPORT_API.md`.

## 1. The flow

1. **Book.** The buyer (on the website) or a staff member (on the buyer's behalf) sends the event, the buyer's name, e-mail and phone, and the tickets wanted. The API checks the event and ticket types, prices the lines from the database, and **holds the seats** for `BOOKING_HOLD_MINUTES` (10 by default). The booking is `PENDING_PAYMENT`. A booking with nothing to pay (complimentary tickets) is `CONFIRMED` at once.
2. **Check out.** The API creates one gateway order for the booking and returns what the checkout page needs. Retrying a failed payment reuses the same gateway order.
3. **Pay.** The buyer pays on the gateway's page. The browser's word counts for nothing: **only the gateway's signed webhook** (or reconciliation, which asks the gateway) changes the booking.
4. **Outcome.** A captured payment confirms the booking and turns the held seats into sold seats. A failed payment moves the booking to `PAYMENT_FAILED`; the seats stay held and the buyer may try again until the hold runs out.
5. **Expiry.** An unpaid booking whose hold has run out becomes `EXPIRED` and its seats go back on sale (a sweep every `BOOKING_SWEEP_INTERVAL_SECONDS`, on every read of the booking, and from the admin panel).
6. **Late or odd payments.** A capture after expiry confirms the booking if the seats are still free. If they are gone, the booking becomes `PAID_UNFULFILLABLE` and a reconciliation issue asks finance to refund the buyer. A capture for a cancelled booking, a wrong amount or an unknown gateway order also opens an issue and changes no booking.

| From | Event | To | Seats |
|---|---|---|---|
| (new) | Booking with something to pay | `PENDING_PAYMENT` | Held |
| (new) | Booking with nothing to pay | `CONFIRMED` | Sold |
| `PENDING_PAYMENT` | Payment failed | `PAYMENT_FAILED` | Still held |
| `PENDING_PAYMENT`, `PAYMENT_FAILED` | Payment captured | `CONFIRMED` | Held → sold |
| `PENDING_PAYMENT`, `PAYMENT_FAILED` | Hold runs out | `EXPIRED` | Released |
| `PENDING_PAYMENT`, `PAYMENT_FAILED` | Buyer or staff cancels | `CANCELLED` | Released |
| `EXPIRED` | Payment captured, seats still free | `CONFIRMED` | Sold |
| `EXPIRED` | Payment captured, seats gone | `PAID_UNFULFILLABLE` (refund issue) | None |
| `CONFIRMED` with nothing paid | Staff cancels | `CANCELLED` | Returned to sale |
| `CONFIRMED` paid | Cancel | Refused: 409 `REFUND_REQUIRED` until refunds exist (D11) | — |
| `CANCELLED`, `PAID_UNFULFILLABLE`, `CONFIRMED` | Payment captured | Unchanged (refund issue) | — |

## 2. Routes

### 2.1 Website (public, no staff session)

| Method | Path | Limit per IP | What it does |
|---|---|---|---|
| POST | `/api/v1/public/bookings` | 10 a minute | Hold seats and create a booking. Needs the `Idempotency-Key` header. Returns the booking, its **access token** and the gateway checkout |
| GET | `/api/v1/public/bookings/:reference` | 60 a minute | The buyer's booking. Needs `X-Booking-Token` |
| POST | `/api/v1/public/bookings/:reference/checkout` | 20 a minute | The gateway checkout for a booking awaiting payment (also to retry). Needs `X-Booking-Token` |
| POST | `/api/v1/public/bookings/:reference/cancel` | 20 a minute | Cancel a booking awaiting payment; its seats are released. Needs `X-Booking-Token` |

A wrong or missing token answers **404**, exactly like an unknown reference. References look like `LPB-7K2M9QXA` (case-insensitive in the path).

Create request:

```json
POST /api/v1/public/bookings
Idempotency-Key: 3b1f0c6e-2a4d-4a53-9d0e-7f6a1c2b9e10

{
  "eventId": "…uuid…",
  "buyer": { "name": "Asha Rao", "email": "asha@example.com", "phone": "+91 98765 43210" },
  "items": [{ "ticketTypeId": "…uuid…", "quantity": 2 }]
}
```

Response (201): `{ booking, accessToken: "lpbk_…", checkout: { provider, providerOrderId, amountMinor, currency, … } | null, replayed }`. Sending the same key and request again returns the same booking with `replayed: true` and creates nothing. Sending the same key with a different request is 409 `IDEMPOTENCY_KEY_REUSED`. `checkout` is null for a free booking, and also if the gateway could not be reached; in that case call `/checkout` again.

### 2.2 Staff: bookings

Every route needs a staff session. The API checks the permission and the caller's **city or event scope** on every call; a booking outside it answers **404**.

| Method | Path | Permission | What it does |
|---|---|---|---|
| GET | `/api/v1/admin/bookings` | `bookings.read` | Bookings in scope, newest first. Filters: `q` (reference, buyer name, e-mail or phone), `status`, `channel`, `eventId`, `createdFrom`, `createdTo`; paged |
| GET | `/api/v1/admin/bookings/bookable-events` | `bookings.create` | Published, upcoming events in scope with their ticket types and seats left |
| POST | `/api/v1/admin/bookings` | `bookings.create` | Book on a buyer's behalf. Same body as the website plus `idempotencyKey` (8–128 characters, one per form) |
| POST | `/api/v1/admin/bookings/expire-holds` | `bookings.manage` | Expire overdue holds now; returns `{ expired }` |
| GET | `/api/v1/admin/bookings/:id` | `bookings.read` | A booking with tickets, holds and status history. `payments` is filled only for holders of `payments.read`, otherwise null |
| POST | `/api/v1/admin/bookings/:id/cancel` | `bookings.manage` | Cancel an unpaid or free booking: `{ reason (5–500), version }` |

Complimentary ticket types need `bookings.manage` (at the event's scope) and are refused on the website.

### 2.3 Staff: payments and reconciliation (GLOBAL only)

| Method | Path | Permission | What it does |
|---|---|---|---|
| GET | `/api/v1/admin/payments` | `payments.read` | Gateway orders, newest first. Filters: `q` (booking reference or gateway ID), `status`; paged |
| GET | `/api/v1/admin/payments/events` | `payments.read` | The gateway event log. Filters: `outcome`, `providerOrderId`; paged |
| GET | `/api/v1/admin/payments/reconciliation/issues` | `payments.read` | Reconciliation issues. Filters: `status`, `kind`; paged |
| POST | `/api/v1/admin/payments/reconciliation/run` | `payments.reconcile` | Ask the gateway about every order still awaiting payment and apply what was missed; returns `{ checked, applied, issues, unreachable, provider }` |
| POST | `/api/v1/admin/payments/reconciliation/issues/:id/resolve` | `payments.reconcile` | Record what was done: `{ resolution (5–1000), version }` |
| GET | `/api/v1/admin/payments/:id` | `payments.read` | A gateway order with its attempts, events and issues |

### 2.4 Gateway webhooks

| Method | Path | Access | What it does |
|---|---|---|---|
| POST | `/api/v1/webhooks/fake-gateway` | Signature only (`X-Fake-Gateway-Signature`: hex HMAC-SHA256 of the raw body) | Apply one gateway event. 400 and nothing stored if the signature is missing or wrong. 200 `{ received, duplicate, outcome }` otherwise. Not rate-limited, so the gateway's retries are never refused |

The body is checked over its **exact bytes** before it is parsed. Events are stored once per (provider, event ID). A duplicate answers 200 with `duplicate: true` and changes nothing. An event that failed while being applied answers 500, is recorded as `FAILED`, and is applied again when the gateway redelivers it.

### 2.5 Development only

| Method | Path | What it does |
|---|---|---|
| POST | `/api/v1/dev/fake-gateway/orders/:providerOrderId/pay` | Stands in for the gateway's checkout page: `{ outcome: "captured" \| "failed", amountMinor?, method?, deliver? }`. The result is sent through the signed webhook unless `deliver` is false (a "lost" webhook, for testing reconciliation). **404 in production and with any other provider.** Not in the OpenAPI document |

## 3. Rules worth knowing

| Rule | Detail |
|---|---|
| Prices | Taken from the ticket type at booking time and copied onto each line. The client never sends a price. `feeMinor` and `taxMinor` are 0 and `pricingProvisional` is true until D11. Only INR. |
| Limits | Each ticket type's `minPerOrder` to `maxPerOrder`; at most 20 tickets per booking; each ticket type once per booking; one booking awaiting payment per buyer per event (by e-mail **or** phone: 409 `ACTIVE_BOOKING_EXISTS`). No lifetime cap. |
| Sales window | The event must be published and not ended; each ticket type active and inside its sales window. A draft event answers 404 to the website. |
| Seats | 409 `SOLD_OUT` names the line (`items.N.quantity`). Nothing is held unless every line fits. |
| Hold | `holdExpiresAt` is shown while the booking awaits payment. The buyer may book again at once after their hold runs out. |
| Phones | Normalised to E.164; a bare 10-digit Indian mobile number gets +91. E-mails are compared lower-cased. |
| Capacity edits | A ticket type's capacity cannot go below its held plus sold seats (422 on `capacity`). The event detail now shows `heldCount`, `soldCount` and `available` per ticket type. |
| Versions | Staff cancel and issue resolution send the `version` they saw (409 `STALE_VERSION` otherwise). |
| Audit | `booking.created`, `booking.confirmed`, `booking.expired`, `booking.cancelled`, `booking.unfulfillable`, `payment.checkout_created`, `payment.captured`, `payment.failed`, `reconciliation.issue_opened`, `reconciliation.issue_resolved`, `reconciliation.run`. Buyer e-mails and phones are not written to the audit trail. |

Errors specific to this area: `IDEMPOTENCY_KEY_REQUIRED` (400), `SOLD_OUT` (409), and `CONFLICT` (409) with detail codes `IDEMPOTENCY_KEY_REUSED`, `ACTIVE_BOOKING_EXISTS`, `REFUND_REQUIRED`, `EVENT_NOT_ON_SALE`, `EVENT_ENDED` and `STALE_VERSION`.

## 4. Configuration

| Variable | Default | Meaning |
|---|---|---|
| `PAYMENT_PROVIDER` | `fake` | Only `fake` exists. **Refused in production** until the gateway is decided (D6). |
| `PAYMENT_FAKE_WEBHOOK_SECRET` | per-process | At least 32 characters. Unset, a random secret is made at start-up (the API logs a warning). |
| `BOOKING_HOLD_MINUTES` | 10 | 1 to 60. |
| `BOOKING_SWEEP_INTERVAL_SECONDS` | 60 | 0 turns the sweep off (tests); expiry still happens on read and from the admin panel. |

## 5. Tables

| Table | Holds |
|---|---|
| `ticket_types` (Phase 5) | Two new counters, `held_count` and `sold_count`, under `CHECK (held_count + sold_count <= capacity)` |
| `ticket_orders` | One booking: reference, event, status, channel, buyer, idempotency and request hashes, totals, hold expiry, status timestamps, version |
| `ticket_order_items` | Its lines, with the ticket type's name, kind and price copied at booking time |
| `inventory_holds` | The seats each booking holds per ticket type: ACTIVE, CONVERTED, RELEASED or EXPIRED |
| `ticket_order_status_history` | Every status change, with who caused it (buyer, staff, system, gateway) |
| `payments` | One gateway order per booking, with its amount and status (CREATED, CAPTURED) |
| `payment_attempts` | Each payment the buyer tried against it, with method and error code (no card data) |
| `payment_events` | Every verified gateway event, once, with its outcome (APPLIED, IGNORED, ISSUE, FAILED) and a reduced payload |
| `reconciliation_issues` | Differences that need a person, and their resolution |

The marketplace's own `bookings` table is not used or changed. Cross-module links (event, ticket type, order) are foreign keys in the migration, not Prisma relations (ADR-004).

## 6. Security review (Phase 7)

Checked against the Phase 7 prompt's requirements and ADR-007, ADR-008 and ADR-009. Each point is covered by `apps/api/test/bookings-payments.test.ts` unless marked otherwise.

| Area | Finding | Status |
|---|---|---|
| Trusting the frontend | No route accepts a price, a total or a payment status from a client. Totals come from the database; a booking changes to paid only through a verified gateway event or reconciliation against the gateway. | Pass |
| Card data | No card, account or UPI data is accepted or stored. Gateway payloads are reduced to IDs, amounts, status, method and error codes before storage (asserted in tests). | Pass |
| Webhook forgery | The signature is checked over the raw body before parsing; a missing or wrong signature answers 400 and stores nothing (tested). The comparison is constant-time. | Pass |
| Duplicate webhooks | UNIQUE (provider, event ID), applied in the same transaction as the booking change; parallel duplicates are tested. | Pass |
| Overselling | Database CHECK plus conditional updates; parallel bookings for the last seats get exactly the seats there are (tested on PGlite only, RISK-T22). | Pass, with RISK-T22 open |
| Duplicate bookings | Idempotency key with request hash; one open booking per buyer per event enforced by partial unique indexes (tested, including parallel replays). | Pass |
| Inconsistent states | CHECK constraints tie every timestamp to its status; seat counters are compared with active holds and confirmed lines at the end of the test run. Lock order is payment row, then booking row, everywhere. | Pass |
| Guest access | Unguessable HMAC token, never stored, constant-time check, 404 on mismatch, rate limits on every public route (RISK-S20). | Pass, retention rule open |
| Staff access | Every admin route has exactly one permission (architecture test). Bookings are scoped by city or event; out-of-scope bookings answer 404 and out-of-scope events cannot be booked. Payments are GLOBAL and finance-only; booking pages hide payments without `payments.read` (tested). No grants exist except Super Admin (D9). | Pass |
| Finance boundary | Reconciliation and issue resolution need `payments.reconcile` (critical). A paid booking cannot be cancelled by anyone until refunds exist. | Pass |
| Fake gateway in production | Refused at start-up; the development checkout route answers 404 in production (config test). | Pass |
| Personal data | Buyer contact details are kept on the booking only; the audit trail omits them (tested). A retention and erasure rule is still needed (DPDP). | Open (RISK-S20) |
| Secrets | No secret is logged or returned. The webhook secret and the token key come from configuration; `.env.example` holds no real values. | Pass |
| Not yet covered | Real gateway signature scheme, refunds and their limits, automatic scheduled reconciliation and alerts, buyer notifications, real-Postgres race tests. | Later phases (D6, D7, D11) |

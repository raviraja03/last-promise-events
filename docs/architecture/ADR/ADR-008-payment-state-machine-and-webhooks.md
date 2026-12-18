# ADR-008 — Payment state machine and webhooks

**Status:** Proposed · **Date:** 2026-12-18 · **Decisions needed:** D6, D11

## Context

**There is no payment code in the repository:**

- **No gateway.** No gateway dependency, no orders, payments, refunds or webhook endpoints, and no ledger.
- **Marketplace bookings.** The marketplace "booking" flow (`quotation accepted → booking PENDING_VENDOR_CONFIRMATION`) takes **no payment**.
- **Patterns worth reusing:**
  - paise BigInt money
  - server-computed totals (`src/server/domain/quotes.ts` never trusts client totals)
  - `Idempotency-Key` header hashing (`src/server/idempotency.ts`)
  - conditional-update transitions with history rows (`src/server/bookings.ts`)

**What the documents require:**

- **PRD** BKG-03/04/07 and FIN-01/05.
- **TRD** §10:
  - Razorpay (proposed)
  - server-side order creation
  - verified webhook as the only proof of payment
  - raw-body signature verification
  - unique provider event IDs and idempotent processing
  - post-commit job enqueue
  - retries and a dead-letter queue
  - reconciliation
  - refunds idempotent and called outside long transactions

## Decision (proposed)

### Gateway

- **Razorpay**, subject to merchant onboarding (D6). Integration goes through a `PaymentProvider` interface (`createOrder`, `verifyWebhook`, `fetchPayment`, `createRefund`, `fetchRefund`), so the domain never imports the SDK.
- A **fake provider** implements the same interface for local development, CI and concurrency tests. It is refused in production by an environment check.

### Order state machine (`orders.status`)

```text
DRAFT ──(hold created)──► PENDING_PAYMENT ──(webhook payment.captured, amount==order.total)──► PAID ──(tickets issued, post-commit job)──► CONFIRMED
   │                          │  ├─(webhook payment.failed)──► PAYMENT_FAILED ──(retry within hold)──► PENDING_PAYMENT
   │                          │  └─(hold expired, no capture)──► EXPIRED
   └─(user abandons)──► CANCELLED
CONFIRMED ──► REFUND_REQUESTED ──(approved)──► REFUND_PENDING ──(webhook refund.processed)──► PARTIALLY_REFUNDED | REFUNDED
CONFIRMED ──(event cancelled)──► REFUND_PENDING (bulk, policy-driven)
```

- **Transitions.** Every transition is a conditional update (`WHERE status = :expected`) plus an `order_status_history` row, inside one transaction.
- **Amounts.** All amounts are computed server-side and **frozen on the order** at hold time: ticket price, fees, taxes, coupon discount and total. The client never sends a price.

### Payment state machine (`payments.status`)

`CREATED → AUTHORIZED → CAPTURED`, `→ FAILED`. The R1 recommendation is **auto-capture**. With manual capture, `AUTHORIZED → CAPTURED` needs a capture job (D6).

### Webhook processing

1. **Endpoint.** `POST /api/v1/webhooks/razorpay` reads the **raw body** (Nest `rawBody: true`) and verifies the HMAC signature with the webhook secret. If the signature is invalid, it returns 400 and logs a metric. **Nothing is persisted.**
2. **Persist the event.** Insert into `payment_events (provider, provider_event_id UNIQUE, type, payload_redacted, received_at)`. On a unique-constraint conflict, return 200 (duplicate, already processed).
3. **Apply the event.** In **one transaction**:
   - load the payment and order `FOR UPDATE`
   - check that the amount and currency match the order
   - apply the transition
   - convert inventory holds to sold (ADR-009)
   - write `transaction_ledger` (FIN-01)
   - mark the event processed
4. **After commit.** Enqueue `booking.ticket-issuance` and the notification jobs. They are enqueued only after the commit, never inside the transaction.
5. **Retries.** Transient failures return 5xx so the provider retries. The event row records the attempts. Repeated failures land in a dead-letter queue and raise an alert.
6. **Late capture.** If the capture arrives after the hold expired and inventory is gone, the order goes to `PAID_UNFULFILLABLE` and an **automatic full refund** is triggered and audited (ADR-009).

### Client redirect

- The checkout return (web redirect or mobile deep link) **only displays** status by polling `GET /orders/:id`. It never sets state.
- The Razorpay checkout signature on the client may be verified to give faster feedback, but it **does not** mark the order paid.

### Reconciliation (`payments.reconciliation` job)

- **Every 15 minutes:** fetch the provider state for `PENDING_PAYMENT` orders older than the hold TTL and for unmatched captures.
- **Daily:** compare provider settlements and payments with the ledger.
- **Variance:** each variance becomes a `reconciliation_issues` row that finance resolves in admin (ADM-15).

### Refunds (BKG-07, FIN-05)

1. A refund request is created as `refunds (idempotency_key UNIQUE, amount, reason, requested_by, policy_snapshot)`. The policy evaluation is stored with it.
2. Approval runs under the `payments.refund` permission. The threshold rules come from ADR-007 and D11.
3. The provider `createRefund` is called **outside** the DB transaction, with the idempotency key in the provider's notes or headers.
4. State is driven by `refund.processed` and `refund.failed` webhooks plus `refunds.reconciliation`.
5. Ticket entitlement is revoked when the refund is approved. A revoked ticket cannot be checked in.

### Secrets

- The gateway key secret and webhook secret are server-only, stored per environment, and rotatable.
- Test-mode keys are used in development and staging, and live keys only in production.

## Alternatives considered

| Option | Why not chosen |
|---|---|
| Confirm on client redirect | Forbidden (PRD §9). |
| Store-and-forward via a payment SaaS orchestrator | Extra vendor, no R1 need. |

## Consequences

- **Tests.** Phase 5 must deliver tests for:
  - duplicate and out-of-order webhooks
  - amount mismatch
  - signature failure
  - late capture after expiry
  - refund idempotency
  - reconciliation of the stale states

  These run against the fake provider. A sandbox end-to-end run uses Razorpay test mode once credentials exist.
- **Live launch gate.** Live transactions need merchant KYC approval and a webhook URL on a public HTTPS host. Both have external lead time.

## Open questions / founder input

- **D6:** gateway confirmation and merchant account, auto- vs manual capture, and settlement account.
- **D11:** the fee model (who pays convenience or gateway fees), GST treatment of tickets (finance or CA review), and the cancellation and refund policy.

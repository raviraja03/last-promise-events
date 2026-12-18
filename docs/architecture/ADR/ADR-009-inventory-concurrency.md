# ADR-009 — Inventory concurrency

**Status:** Proposed · **Date:** 2026-12-18 · **Decision needed:** D11

## Context

- **What exists.** There are no ticket types, inventory, holds or orders in the repository. The nearest existing pattern is `availability_blocks` (vendor calendar days), which is not ticket inventory.
- **What the documents require:**
  - PRD §9 and BKG-02: atomic holds and decrements that **never oversell**.
  - TRD §10:
    - conditional updates or row locks
    - a short transaction that creates an expiring hold and a pending order
    - no DB transaction held open during payment
    - expiry or failure releases inventory
    - reconciliation of stale states

## Decision (proposed)

### Schema

| Table | Columns and constraints |
|---|---|
| `ticket_types` | `event_id`, `name`, `kind` (`GENERAL`, `VIP`, `EARLY_BIRD`, `GROUP`, `COMPLIMENTARY`), `price_minor`, `currency`, `sales_start_at`, `sales_end_at`, `min_per_order`, `max_per_order`, `status` |
| `ticket_inventory` | One row per ticket type: `capacity`, `sold`, `held`. **`CHECK (sold >= 0 AND held >= 0 AND sold + held <= capacity)`** |
| `event_capacity` (optional) | An event-wide cap when several ticket types share one venue capacity, with the same CHECK. A hold updates both rows in the same statement order (ticket type first, then event) to avoid deadlocks. |
| `inventory_holds` | `order_id`, `ticket_type_id`, `quantity`, `expires_at`, `status` (`ACTIVE`, `CONVERTED`, `RELEASED`, `EXPIRED`). **UNIQUE** (`order_id`, `ticket_type_id`) |

### Reserve

This is a single short transaction: the checkout call carries an `Idempotency-Key`.

```sql
UPDATE ticket_inventory
   SET held = held + :qty, updated_at = now()
 WHERE ticket_type_id = :tt
   AND capacity - sold - held >= :qty
RETURNING capacity - sold - held AS remaining;
```

- **Sold out.** Zero rows updated means SOLD_OUT for that quantity. The order is not created.
- **Per-customer limits.** `max_per_order` and limits per verified contact are checked in the same transaction.
- **Hold TTL.** Proposed 10 minutes, configurable in settings. It must exceed the gateway's checkout window. Confirm during D6.

### Convert

Done inside the webhook transaction (ADR-008):

```sql
UPDATE ticket_inventory SET held = held - :qty, sold = sold + :qty WHERE ticket_type_id = :tt AND held >= :qty;
UPDATE inventory_holds SET status = 'CONVERTED' WHERE id = :hold AND status = 'ACTIVE';
```

- If the hold is no longer `ACTIVE` (it expired), the conversion tries a fresh conditional reserve-and-sell in one step.
- If that fails, the order becomes `PAID_UNFULFILLABLE` and is auto-refunded (ADR-008).

### Release

- **On expiry.** The `booking.hold-expiry` delayed job (BullMQ, scheduled at `expires_at`) runs `UPDATE … SET held = held - :qty` guarded by `inventory_holds.status = 'ACTIVE' → 'EXPIRED'` in one transaction. It is idempotent.
- **Lazy sweep.** A periodic sweep catches any holds the jobs missed (for example after a Redis outage), so Redis is never the source of truth.
- **On failure.** Payment failure with no retry, and user cancellation, release the hold the same way.

### Complimentary and admin adjustments

- These go through the same conditional update, under the `inventory.adjust` permission, and are audited.
- Capacity can never be reduced below `sold + held`: the CHECK enforces it.

### Transaction isolation

The default `READ COMMITTED` is enough, because every invariant is enforced by a single conditional `UPDATE` plus the CHECK. `SERIALIZABLE` is not required.

## Alternatives considered

| Option | Why not chosen |
|---|---|
| `SELECT … FOR UPDATE` then update | Correct, but holds row locks longer. The conditional update is a single round-trip. |
| Redis counters as primary | Not transactional with Postgres, and PostgreSQL is the source of truth (Milestones §8). |
| One row per seat or ticket pre-generated | Needed only for reserved seating, which is not in R1. |

## Consequences

**Phase 5 exit gate.** These concurrency tests must pass against a real PostgreSQL instance in CI:

- N parallel checkouts for the last K tickets produce exactly K holds.
- Expiry racing a late webhook.
- A duplicate webhook does not double-sell.
- Capacity reduction racing a reserve.

## Open questions / founder input

- **D11:** the hold TTL, per-customer purchase limits, and whether event-wide shared capacity is needed for the first event formats.

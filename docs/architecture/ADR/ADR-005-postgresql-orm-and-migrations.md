# ADR-005 — PostgreSQL, ORM and migrations

**Status:** **Accepted** (founder, 2026-12-18, D2 + D5 — PostgreSQL + Prisma retained; no table renames or drops) · **Date:** 2026-12-18

## Context

**Repository standard:**

- **ORM and database.** **Prisma 7.10.1** with the `prisma-client` generator (ESM output to `src/generated/prisma`), `@prisma/adapter-pg` and `pg`, on **PostgreSQL**. The config file is `prisma7.config.ts`, and migrations use `DIRECT_URL` with a fallback to `DATABASE_URL`.
- **Conventions in the existing schema:**
  - UUID primary keys via `gen_random_uuid()` and `snake_case` table and column names through `@map`.
  - `timestamptz(6)` timestamps.
  - Statuses stored as **VARCHAR + CHECK constraints** that mirror zod enums, not Prisma enums.
  - Money stored as **BigInt minor units (paise)** with a `currency CHAR(3)` column.
  - Optimistic state transitions through `updateMany … where status = <expected>`.
  - Raw SQL only as tagged templates.

**Migrations:**

| Migration | Branch | Tables |
|---|---|---|
| `20261117090000_event_enquiries` | `main` + `launching-soon` | 4 tables: `event_enquiries`, `enquiry_activity`, `admin_sessions`, `rate_limit_buckets` |
| `20261216104823_marketplace_foundation` | `launching-soon` only | 760 lines: identity, marketplace, audit and media tables |

**Unknown:** whether the second migration has been applied to any shared or production database. The production site is down (502), and no server access was available to this audit.

**Name collision.** The marketplace migration created a table named **`events`**, a *customer's personal event plan*. TRD §9 reserves `events` for the **catalogue of bookable events**. Its `bookings` table (vendor bookings from quotations) and `enquiries` table (consumer→vendor) also collide with R1 meanings.

**Tracked generated client.** `src/generated/prisma/*` is in `.gitignore` but **is tracked in Git** on both branches. It is stale: `main`'s tracked client knows 4 models. The build runs `prisma generate` anyway.

## Decision (proposed)

1. **Keep PostgreSQL and Prisma 7** (TRD §2: "Prisma … confirm in Phase 0"). This is now confirmed by repository evidence.
2. **Move the schema** and migrations into `packages/db`. Only `apps/api` and `apps/worker` import it, and the web and mobile clients never touch the database. Untrack `src/generated/prisma` in Phase 1.
3. **Keep the conventions above** (VARCHAR+CHECK statuses, paise BigInt, UUIDs, `timestamptz`, `snake_case`). Add these rules:
   - **Uniqueness.** Every money-moving or idempotency key has a DB **UNIQUE** constraint. That covers the provider payment and event IDs, idempotency key hashes and ticket tokens.
   - **Invariants.** Every inventory invariant has a DB **CHECK**, for example `sold + held <= capacity` (ADR-009).
   - **Audit log.** `audit_logs` is append-only. The runtime DB role gets no `UPDATE` or `DELETE` on it (needs ADR-010's role separation).
   - **Soft delete.** Soft delete (`deleted_at`) is used only where retention or audit needs it. Retention periods are a founder/legal decision (D15).
4. **Resolve the collisions with no renames and no drops (founder D2: "Do not delete existing tables, migrations, APIs or data").** Existing marketplace tables, columns and migrations are left exactly as they are. **New R1 tables take names that do not collide:**

   | R1 concept | Existing marketplace table (unchanged) | R1 table / Prisma model |
   |---|---|---|
   | Bookable catalogue event | `events` (customer's personal plan) | **`catalogue_events` / `CatalogueEvent`** |
   | Event dates / sessions | — | `catalogue_event_sessions` / `CatalogueEventSession` |
   | Customer ticket purchase | `bookings` (vendor booking from quotation) | **`orders`** + `order_items` / `Order`, `OrderItem` (no collision) |
   | Lead / enquiry | `enquiries` (consumer→vendor) | **reuse `event_enquiries`** (migration 1, already the R1 lead intake) |
   | Notifications | `notifications` (in-app inbox) | reuse it, with additive nullable columns only if needed; the R1 send log goes in a new `notification_deliveries` table |

   - **Child tables** of the R1 tables follow the same prefix rule where the plain name is ambiguous.
   - **Marketplace models in Prisma.** They stay in the Prisma schema, so the client still type-checks the legacy routes. In Phase 1, verify that Prisma 7's multi-file schema can hold them in a separate `marketplace.prisma` file. If it cannot, mark them with a `/// MARKETPLACE (R2, dormant)` comment block.
   - **No R1 code reads or writes marketplace tables**, except the shared identity, audit, media and push tables listed in ADR-011 §5.
   - **Pre-flight check.** Before any R1 migration runs against a shared database, Phase 1 verifies that database's actual migration state with a read-only `prisma migrate status`. Never assume it (founder D5).
5. **Migration discipline:**
   - Every migration is reviewed in its PR.
   - Migrations are **backward-compatible** (expand → migrate → contract) so the API can roll back one version.
   - `prisma migrate deploy` runs only as an explicit release step after a fresh backup, never on app start.
   - There is no `migrate reset` or `db push` against any shared database.
   - Seeds are idempotent and environment-scoped: permissions and role templates are seeded everywhere, demo data only in local and staging.
6. **Credentials.** Separate DB roles: `migrator` (DDL) and `app_runtime` (DML on owned tables, no DDL, append-only audit).

## Alternatives considered

| Option | Why not chosen |
|---|---|
| TypeORM | The TRD allows it only if the repo is standardised on it. It is not: the repo uses Prisma. |
| Prisma enums instead of VARCHAR+CHECK | This breaks the existing convention, and enum changes are DDL-heavy. |
| Drizzle | A migration cost with no R1 benefit. |

## Consequences

- **Phase 1 dependency.** Phase 1 must establish the true production migration state before any R1 migration is written. A read-only `prisma migrate status` against production needs the owner's server access.
- **Phase 2 foundation.** The `users`, `user_sessions`, `auth_tokens`, `audit_log` and `media_assets` tables from the marketplace migration are the base of R1 identity. They are extended, not recreated.

- **Production safety (D5).** Destructive production changes (DROP, column narrowing, data rewrite, `migrate reset`) are never run without **explicit founder approval and a verified, restore-tested backup**.

## Open questions / founder input

- D2 and D5 are decided. They still need these facts, to be verified in Phase 1 with owner access:
  - Is any production or shared database on the marketplace migration?
  - Are there real users or vendors in it?
  - Who holds the DB credentials, and where is Postgres hosted?

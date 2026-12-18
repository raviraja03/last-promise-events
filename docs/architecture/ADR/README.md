# Architecture Decision Records — Release 1

**Prepared:** 2026-12-18 (Release 1, Phase 0). **Updated 2026-12-18 with founder decisions D1–D5 and D14** (see `../DECISION_LOG.md`). ADR-001, 002, 004, 005, 010 and 011 are **Accepted**. ADR-003, 006, 007, 008 and 009 stay **Proposed** until D6–D11 and D13 are decided.

These ADRs come from TRD v1.0 §19 and are grounded in the repository audit (`../REPOSITORY_AUDIT.md`). Where the TRD and the existing repository disagree, the ADR states both sides, recommends one and lists the founder decision it needs. Decision IDs (D1, D2, …) refer to `../RELEASE_1_EXECUTION_PLAN.md` §6.

| ADR | Title | Recommendation in one line | Founder decision | Status |
|---|---|---|---|---|
| [ADR-001](ADR-001-monorepo-and-package-manager.md) | Monorepo and package manager | **npm workspaces + Turborepo** with the TRD layout, migrated incrementally (founder D4). | D4 | Accepted |
| [ADR-002](ADR-002-customer-and-admin-web-boundaries.md) | Customer and admin web boundaries | Two Next.js apps, separate deployments and origins. `/admin` leaves the customer site. | D4, D13 | Accepted (hostnames: D13) |
| [ADR-003](ADR-003-expo-and-native-constraints.md) | Expo and native constraints | Keep the existing Expo SDK 58 app as the single customer app. Hosted checkout with deep-link return. The Partner app is deferred to R2. Marketplace screens are kept behind a build flag. | D6, D10, D13 | Proposed |
| [ADR-004](ADR-004-nestjs-module-boundaries.md) | Backend: NestJS module boundaries | New `apps/api` NestJS modular monolith (per TRD), migrating the existing Next.js route-handler backend module by module. No big-bang rewrite. | D3 | Accepted |
| [ADR-005](ADR-005-postgresql-orm-and-migrations.md) | PostgreSQL, ORM and migrations | Keep PostgreSQL + Prisma 7 and the existing conventions. A shared `packages/db`. Additive, reviewed migrations. **No renames:** R1 uses non-colliding names (`catalogue_events`). | D2, D5 | Accepted |
| [ADR-006](ADR-006-authentication-and-sessions.md) | Authentication and sessions | One identity table with separate customer and staff policies. Short-lived access token plus rotating refresh token. Cookies + CSRF on web, SecureStore on mobile. Mandatory TOTP MFA for staff. | D8, D9 | Proposed |
| [ADR-007](ADR-007-rbac-precedence-and-scopes.md) | RBAC precedence and scopes | Code-registered permission keys and seeded editable roles. Explicit deny wins. Scope intersection, delegation ceiling, last-Super-Admin guard, one pure evaluator. | D9 | Proposed |
| [ADR-008](ADR-008-payment-state-machine-and-webhooks.md) | Payment state machine and webhooks | Razorpay (proposed). Webhook-authoritative order and payment state machines, an idempotent `payment_events` ledger and reconciliation jobs. | D6, D11 | Proposed |
| [ADR-009](ADR-009-inventory-concurrency.md) | Inventory concurrency | Conditional-update counters with a CHECK backstop, expiring holds, conversion at webhook time and auto-refund on late capture. | D11 | Proposed |
| [ADR-010](ADR-010-hosting-secrets-backups-deployment.md) | Hosting, secrets, backups and deployment | Stay on the existing Ubuntu VPS + nginx for R1 under systemd, with PostgreSQL + Prisma retained, Redis + BullMQ, S3-compatible storage (R2 vs S3 evaluated in Phase 1), GitHub Actions, and separate staging and production. | D5, D14 | Accepted |
| [ADR-011](ADR-011-disposition-of-pre-prd-marketplace-code.md) | Disposition of pre-PRD marketplace code | Keep the `launching-soon` vendor-marketplace code dormant and out of R1 surfaces. Isolate it behind `FEATURE_MARKETPLACE` flags. Reuse its identity, audit and media foundations. Never delete code, tables, APIs or data. | D2 | Accepted |

ADR-011 is not in the TRD list. It is added because the audit found a vendor-marketplace implementation that conflicts with the PRD's R1 scope.

## Architecture validation summary (Phase 0 brief §7)

**Cost assumptions.** Cost figures are qualitative. No provider prices were looked up in Phase 0. Choose providers at D5 and D7 with current quotes.

| Area | Current implementation (evidence) | Recommended | Advantages | Disadvantages | Migration impact | Cost / operations |
|---|---|---|---|---|---|---|
| Monorepo vs separate repos | One repo. Web at the root, `apps/mobile`, `packages/*` through path aliases, two npm lockfiles, no workspaces | **One monorepo** with npm workspaces + Turborepo (ADR-001, decided D4) | Shared contracts, atomic cross-app changes, one CI | Expo resolution under workspaces needs a spike; it is a larger repo | Move the web into `apps/customer-web` (one PR). Change the deploy path. | Free tooling. CI minutes grow modestly. |
| Customer/admin separation | Admin inside the customer Next.js app, with one env admin | **Separate `apps/admin-web`** on its own origin (ADR-002) | Isolation of cookies, CSP and deploys. No admin in the public bundle. Supports MFA and IP restriction. | One more deployable | Rebuild 6 admin pages against the API. Retire `/admin`. | One more systemd service and TLS host. Negligible cost. |
| React Native / Expo | Expo 58 / RN 0.88, CNG, expo-router, SecureStore. Marketplace screens. | **Keep Expo.** Reuse the shell. Replace the features. Use EAS. (ADR-003) | One codebase for iOS and Android. OTA updates are possible. Existing shell. | Native modules need dev builds. Store-review lead time. | Flag off the marketplace screens (kept, D2). Add R1 journeys, push and links. | Apple and Google developer programme fees (verify the current amounts at enrolment). EAS plan optional (local builds are possible). |
| Backend: NestJS modular monolith | Next.js route handlers (63) inside the website | **NestJS `apps/api` + `apps/worker`** with a strangler migration (ADR-004, **D3**) | Guards and DI for RBAC, OpenAPI, workers sharing code, independent deploys | Port the reusable logic. +1.5–3 ew in Phases 1–2. A team learning curve if new to Nest. | Legacy routes stay until replaced. The mobile base URL changes. | Two more Node processes. Small RAM increase on the VPS. |
| PostgreSQL schema strategy | One schema. VARCHAR + CHECK, paise BigInt, UUIDs. 2 migrations. | **Keep.** Add DB-level invariants (CHECK, UNIQUE, partial unique), an append-only audit role, expand/contract migrations (ADR-005) | Integrity enforced even if code is wrong | More migration review effort | No renames: R1 tables use non-colliding names (D2) | PostgreSQL retained (D5). Managed hosting still recommended; to confirm. |
| Prisma vs other ORM | Prisma 7.10.1 + adapter-pg, ESM client | **Keep Prisma.** Use `$queryRaw` tagged templates for conditional inventory and lock SQL. | Repo-standard and typed. The team already uses it. | Advanced SQL (partial indexes, CHECKs) lives in SQL migrations. CLI advisories (RISK-S07). | Move to `packages/db`. Untrack the generated client. | — |
| Redis + BullMQ | None | **Introduce Redis + BullMQ** (11 queues, TRD §13) plus a DB outbox | Retries, delays (hold expiry), DLQ, decoupled email and push | New infrastructure component; Redis is not the source of truth | New `apps/worker` | Managed Redis or VPS Redis with AOF. |
| API versioning | `/api/v1` (v1 envelope); legacy `/api/*` with a different shape | **`/api/v1`** on the API host, the TRD envelope, additive changes only, `/v2` only for breaking changes | Mobile clients in the field keep working | Must maintain backward compatibility for older app versions | Legacy shapes retired after cut-over | — |
| Shared API contracts | `@lp/contracts` (zod), used by mobile and partly by the server | **zod contracts as the single source.** OpenAPI generated from them. `@lp/api-client` typed. | One validation source for web, mobile and API | zod-to-OpenAPI tooling choice | Marketplace schemas stay, outside the R1 OpenAPI surface | — |
| Object storage | Local disk (`STORAGE_DRIVER=local`) | **S3-compatible + CDN** (D5: evaluate Cloudflare R2 vs AWS S3). Private bucket + signed URLs. | Durable, scalable, image optimisation at the edge | Provider dependency | Copy existing files, rewrite keys | Pay-per-GB storage and egress. |
| Deployment | Manual process on an Ubuntu VPS + nginx (502 incident) | **VPS + systemd per service**, release directories, staging, managed DB (ADR-010) | Low cost, close to the current setup | SPOF; operations stay in-house | Infrastructure templates, deploy scripts | VPS plus small staging host. |
| CI/CD | None | **GitHub Actions:** lint, typecheck, unit and integration (service containers), build, audit, gitleaks; manual-approval deploys | Gates every merge | CI maintenance | New workflow files | Within GitHub's free tier for private repos at modest usage (verify the plan). |

**Microservices** are not recommended. No R1 requirement (scale, team topology or isolation) justifies them, and the TRD mandates a modular monolith.

## Format

Each ADR has these parts: **Context** (with repository evidence) → **Decision (proposed)** → **Alternatives considered** → **Consequences** → **Open questions / founder input**.

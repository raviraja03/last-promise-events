# ADR-004 — Backend: NestJS modular monolith and module boundaries

**Status:** **Accepted** (founder, 2026-12-18, D3 — NestJS + TypeScript modular monolith, incremental migration, no big-bang rewrite, no microservices in R1) · **Date:** 2026-12-18

> **Founder confirmation (2026-12-18, P1-C2):** ADR-004's module boundaries are authoritative over the Phase 1 prompt's list. RBAC is **one** module (roles and permissions inside it). Media is one module (no separate "uploads"). Check-in lives in `tickets`. CMS, support, reviews, operations, reports and settings are added in their implementation phases.

## Context: the conflict

| Source | Says |
|---|---|
| TRD §2, §3, §5, §8 | Backend is a **NestJS + TypeScript modular monolith** with REST + OpenAPI, BullMQ workers and NestJS guards for RBAC. |
| Milestones §8 | "Backend: NestJS + TypeScript modular monolith". |
| Repository (`launching-soon`) | The **only backend is Next.js route handlers** inside the website: 4 legacy `/api/*` and ~55 `/api/v1/*` handlers, with server logic in `src/server/*`. |
| Prior repo decisions (`docs/mobile/ARCHITECTURE.md` §1, `docs/launch/IMPLEMENTATION_PLAN.md`) | "**One backend.** The existing Next.js app is the only backend … no second API service". |

**Quality of the existing backend.** It is reasonable, and these parts transfer directly to NestJS:

- the request-id and error envelope (`src/server/http.ts`)
- zod validation
- bounded body reads
- keyed-HMAC session tokens
- a DB-backed rate limiter
- idempotency keys
- audit writes
- conditional-update state transitions

**Scope of the existing backend.** Most of its routes serve the vendor marketplace, which is not in R1 (ADR-011). The R1-relevant backend that exists is small:

- legacy enquiry intake and admin enquiry management
- customer identity: register, verify, login, sessions, password reset, `me`, account deletion
- media upload and serve
- audit and notification persistence

**What R1 adds that does not exist:**

| Area | What is needed |
|---|---|
| Payments and inventory | Raw-body webhook handling, inventory holds and a reconciliation worker |
| Separate clients | A separate admin app consuming the same API |
| Authorisation | Deny-by-default RBAC enforced on every protected operation |
| API contract | OpenAPI |
| Background work | 11 BullMQ queues (TRD §13) |

## Decision (accepted, founder D3, 2026-12-18)

**Introduce `apps/api` (NestJS) as the single authoritative backend and migrate with a strangler pattern.**

1. **Modules.** One Nest module per TRD §5 domain:
   - `auth`, `users`, `rbac`, `customers`, `catalogue`, `events`, `tickets`, `bookings`
   - `payments`, `refunds`, `coupons`, `enquiries`, `crm`, `operations`
   - `vendors` (internal R1 records only), `cms`, `notifications`, `support`, `reviews`
   - `reports`, `audit`, `media`, `settings`, `health`

   Each module owns its controllers, DTO validation, services, persistence access and tests.
2. **Module rules:**
   - **Cross-module access** goes through exported services only, never through another module's tables. Lint rules enforce this (`eslint-plugin-boundaries` or Nest module-import checks). Reporting reads go through `reports` read models or SQL views, never ad hoc joins in other modules.
   - **Validation** uses zod schemas from `@lp/contracts` through a Nest zod pipe, so web, mobile and api share one schema source. OpenAPI is generated from the same schemas (a zod-to-OpenAPI generator, chosen in Phase 1).
   - **Authorisation:**
     - A global `AuthGuard` authenticates every request.
     - A global `PermissionGuard` is deny by default: an endpoint with no `@RequirePermission(...)` or `@Public()` decorator **fails closed**.
     - Services call `authz.assertScope(...)` on loaded resources, and repositories apply scope filters to list queries (ADR-007).
   - **Errors and logging.** One exception filter emits the TRD §6 envelope (`success`, `error{code,message,details}`, `requestId`). Logs are structured JSON with a request ID (pino) and contain no secrets or OTPs.
   - **Worker.** `apps/worker` runs the same modules' job processors with a different bootstrap. API and worker share `packages/db`.
3. **Migration order.** Port only what R1 needs:
   - **Phase 2:** identity, sessions, audit and media.
   - **Phase 7:** legacy enquiry intake and admin enquiry management.
   - **Never ported in R1:** marketplace routes (ADR-011).

   **Founder D3 conditions.** No big-bang rewrite. Each legacy route **stays operational until its Nest replacement is tested and approved** and the client is switched.

   A replaced, non-marketplace legacy handler is not deleted. It is first **disabled behind a flag** (it returns 410 or 404). Deletion happens only in a later, separately approved PR, after one stable release.

   **Marketplace handlers are never deleted in R1.** They stay in customer-web behind `FEATURE_MARKETPLACE` (founder D2, ADR-011 §2).
   No microservices in R1: `apps/api` and `apps/worker` are two entrypoints of one modular-monolith codebase.
4. **Calling the API:**
   - **customer-web** calls the API from server components and route handlers (BFF). Public catalogue pages use cached server fetches for SEO.
   - **mobile** calls the API directly over HTTPS with a bearer token.

## Alternatives considered

| Option | Pros | Cons |
|---|---|---|
| **A. NestJS `apps/api` (recommended)** | Matches TRD and Milestones. Clean guard and DI model for RBAC. A worker shares the code. Independent deploys of web, admin and API. | Phase 1–2 cost: an estimated +1.5–3 engineer-weeks over B. Legacy logic must be ported. |
| B. Keep Next.js route handlers as the backend, adding admin-web as a client of the customer-web API | Reuses ~60 handlers. No port. | The customer site becomes the API for admin and mobile, coupling their deploys. No DI or guard framework, so RBAC is hand-rolled per handler. The worker would be a separate process importing Next code. Contradicts the TRD. |
| C. Separate Express or Fastify API | Lighter than Nest. | Same porting cost as A without the module and guard conventions the TRD asks for. |

## Consequences

- **Supersedes earlier decisions.** The "one backend = Next.js" decision in `docs/mobile/ARCHITECTURE.md` and `docs/launch/IMPLEMENTATION_PLAN.md` is superseded if D3 approves option A. Those documents should be marked historical.
- **Production.** The production topology gains an API process and a worker process (ADR-010).
- **API base URL.** The mobile app's base URL changes to the API origin. Proposed: `api.lastpromiseevents.com`, or the path `/api/v1` proxied by nginx (D13).

## Open questions / founder input

- D3 is decided (option A). Two items remain for Phase 1: choosing the zod-to-OpenAPI generator, and naming the R1 API host (D13).

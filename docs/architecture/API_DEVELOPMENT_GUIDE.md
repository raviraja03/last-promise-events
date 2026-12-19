# API Development Guide (`apps/api`)

**Prepared:** 2026-12-19 · Release 1, founder "Phase 3 — NestJS Backend Foundation" (D21) · **Status:** foundation in place, awaiting founder review.

This guide is the contract for everyone who adds code to `apps/api`. It turns TRD §6, ADR-004 (modules), ADR-005 (database), ADR-006 (sessions) and ADR-007 (permissions) into concrete rules. Every rule here is either enforced in code or checked by a test, except where it says *convention*.

---

## 1. What exists today

| Area | State |
|---|---|
| Runtime | NestJS 12.7 on Express 5, Node ≥ 22.12, TypeScript compiled by `tsc` to ESM (`module: nodenext`). No Nest CLI, no Jest. |
| Modules | 19 domain modules (§3). **Only `health` has routes.** `auth` and `rbac` provide the global guards. The other 16 are empty boundaries. |
| Auth | Global guards are wired, but **there is no session store yet**: every protected route returns `401`. There is no bypass and no mock. Real sessions arrive with the identity work (execution-plan Phase 2). |
| Database | Prisma client generated **read-only** from the shared root `prisma/schema.prisma`. The API never migrates (P1-C5 open). |
| Website API | The existing Next.js routes (`/api/*`, legacy `/api/v1/*`) are **unchanged and still serve production traffic** (§16). |

## 2. Running it

From the repository root:

| Command | What it does |
|---|---|
| `npm run api:dev` | Generates the Prisma client, compiles in watch mode and restarts on change. Reads `apps/api/.env` if present. |
| `npm run api:build` / `npm run api:start` | Production build to `apps/api/dist`, then `node dist/main.js`. |
| `npm run --workspace apps/api test` | Compiles the tests and runs them with `node --test` (no database needed). |
| `npm run --workspace apps/api lint` / `typecheck` / `format:check` | Static checks. |
| `npm run --workspace apps/api openapi` | Writes `apps/api/openapi.json` (ignored by git; a CI artefact later). |
| `npm run verify` | All workspaces, website included. |

Configuration is documented in `apps/api/.env.example`. The process **refuses to start** on an invalid environment and names each bad variable and rule, never its value. Defaults are safe for local work: bind to `127.0.0.1:4000`, no CORS, no proxy trust, Swagger on outside production.

Useful URLs (development): `http://127.0.0.1:4000/api/v1/health/live`, `/api/v1/health/ready`, `/api/v1/docs` (Swagger UI), `/api/v1/docs/openapi.json`.

## 3. Layout and module boundaries (ADR-004)

```
apps/api/src
├── main.ts                 bootstrap: config → Nest → listen; graceful shutdown
├── app.module.ts           root module: global guards, pipe, interceptor, filter
├── app.setup.ts            Express-level pipeline (request ID, headers, CORS, body parsing, versioning, Swagger)
├── config/                 zod env schema → frozen AppConfig (inject with @Inject(APP_CONFIG))
├── logging.ts              pino options
├── openapi.ts              OpenAPI document and Swagger UI
├── common/                 http (envelopes, error codes, filter), validation, pagination. No domain code.
├── infrastructure/prisma/  PrismaService (the only importer of the generated client)
└── modules/<name>/         <name>.module.ts + index.ts (public API) + the module's own files
```

Modules: `auth`, `users`, `rbac`, `events`, `catalogue`, `bookings`, `payments`, `tickets`, `enquiries`, `crm`, `media`, `notifications`, `cms`, `support`, `operations`, `reports`, `audit`, `settings`, `health`. Each `<name>.module.ts` header says what the module is for, which execution-plan phase builds it, which tables it will own (`API_AND_DATABASE_PLAN.md` §1) and which modules it may depend on.

**Rules** (tested in `test/architecture.test.ts`):
1. A module imports another module **only through its `index.ts`**. Deep imports (`../crm/crm.service.js`) fail the build's tests.
2. Only `infrastructure/prisma` imports the generated Prisma client. Modules get data through their own repository/service; **modules never read another module's tables** (the one exception is `reports`, through read-only views).
3. `common/` and `config/` never import from `modules/`.
4. Every folder in `modules/` is registered in `modules/index.ts` (`DOMAIN_MODULES`).
5. Cross-module side effects after a commit go through domain events and the outbox (*convention*; built with the worker).

Use explicit constructor fields rather than parameter properties (`private readonly x: X;` assigned in the constructor), as the rest of the codebase does.

## 4. Request and response conventions

**Base path.** Everything is under `/api/v1` (URI versioning; the version is set per controller with `@Controller({ path, version: "1" })`). A breaking change ships as `v2` beside `v1`; `v1` stays until its clients have moved. Paths outside `/api/` return the JSON 404 envelope.

**Audiences** (*convention*, from TRD §6): `/api/v1/public/*` (no auth), `/api/v1/me/*` (customer session, own records only), `/api/v1/admin/*` (staff session + permission), `/api/v1/webhooks/*` (signature-verified). Health lives at `/api/v1/health/*`.

**Success envelope** (every 2xx JSON response; added by `ResponseEnvelopeInterceptor`):

```json
{ "success": true, "data": { … }, "meta": { … }, "requestId": "…" }
```

Handlers return plain data. To attach `meta` (pagination), return `new ApiResult(data, meta)`. `@RawResponse()` opts a handler out (file downloads, provider-dictated webhook replies); errors are still enveloped.

**Error envelope** (every error; written only by `ApiExceptionFilter`):

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "Some fields are missing or invalid.",
    "details": [{ "path": "email", "message": "Enter a valid email" }],
    "fields": { "email": "Enter a valid email" }
  },
  "requestId": "…"
}
```

- `code` is stable and machine-readable; clients branch on it, never on `message`.
- `message` is safe to show to a user. For 5xx it is always the generic text.
- `details` is always present (empty array if nothing to add).
- `fields` appears only on `VALIDATION_FAILED`: the first message per field path. It is kept because `@lp/api-client` and the mobile contract (`docs/mobile/API_CONTRACTS.md`) already read `error.fields`.
- Stacks, causes, SQL and connection strings are **never** sent (tested). 5xx errors are logged in full on the server.

**Data formats** (*convention*): JSON bodies only (`Content-Type: application/json`; anything else is `415`). camelCase keys. IDs are UUID strings. Timestamps are ISO-8601 UTC strings. Money is an integer in paise plus a `currency` (ISO 4217), never a float. Enums are UPPER_SNAKE strings. Omit absent optional fields or send `null`; never send empty strings as "no value".

**Status codes:** `200` read/update, `201` create (Nest's default for POST), `204` delete with no body, `202` accepted for async work. Error statuses come from the error code (§6); never pick one by hand.

**Headers.** Every response carries `X-Request-Id`, `Cache-Control: no-store` and the security headers (§11). Clients send `Authorization: Bearer <token>` (§8), optional `X-Request-Id`, and `Idempotency-Key` where required (§9).

## 5. Validation

Validation uses **zod v4** through Nest 12's built-in Standard Schema support. Declare the schema on the parameter decorator; the global pipe validates it and passes the **parsed output** (coerced, defaulted, unknown keys stripped) to the handler:

```ts
const createLeadSchema = z.object({
  name: z.string().trim().min(2),
  email: z.email(),
  guests: z.coerce.number().int().min(1).max(5000),
});

@RequirePermission("crm.leads.create")
@Post()
create(@Body({ schema: createLeadSchema }) body: z.output<typeof createLeadSchema>) { … }
```

Rules:
- **Every** `@Body`, `@Query` and `@Param` a handler reads declares a schema. An undeclared argument is passed through unvalidated.
- Query strings are strings: use `z.coerce.number()` and the list helpers (§7).
- Failure is `422 VALIDATION_FAILED` with `details` and `fields`. Paths are dotted (`items.0.name`).
- Validate shape here; enforce business rules (state transitions, ownership) in the service and throw `ApiException` with the matching code.
- The same zod schema documents the endpoint in OpenAPI automatically (§12).
- Do not use `class-validator` or `@nestjs/config` (lint-enforced).

Shared schemas: when a schema is part of a client contract it belongs in `@lp/contracts`. `apps/api` cannot import `@lp/contracts` at runtime yet, because the package ships TypeScript sources. This is an open item (§17).

## 6. Error codes

Defined in `src/common/http/error-codes.ts`. **Add codes; never rename or reuse one.** Throw them with `throw new ApiException(ErrorCode.CONFLICT, { message?, details?, headers? })`; the status comes from the table.

| Code | Status | When |
|---|---|---|
| `BAD_REQUEST` | 400 | Malformed request (invalid JSON, bad cursor) |
| `VALIDATION_FAILED` | 422 | Schema validation failed (`details` + `fields`) |
| `IDEMPOTENCY_KEY_REQUIRED` | 400 | Missing `Idempotency-Key` where required |
| `UNAUTHENTICATED` | 401 | No valid session |
| `SESSION_EXPIRED` | 401 | Session expired; client should sign in again |
| `INVALID_CREDENTIALS` | 401 | Wrong OTP or password (no account enumeration) |
| `PAYMENT_REQUIRED` | 402 | Payment needed to continue |
| `FORBIDDEN` | 403 | Authenticated but not permitted (also: route without an access policy) |
| `NOT_FOUND` | 404 | Unknown route, or a resource the caller cannot see |
| `METHOD_NOT_ALLOWED` | 405 | Method not supported |
| `CONFLICT` | 409 | State conflict |
| `ALREADY_EXISTS` | 409 | Unique resource already exists |
| `INVALID_TRANSITION` | 409 | State machine refuses the transition |
| `SOLD_OUT` | 409 | Inventory exhausted |
| `PAYLOAD_TOO_LARGE` | 413 | Body over `BODY_LIMIT` |
| `UNSUPPORTED_MEDIA_TYPE` | 415 | Body is not JSON |
| `UPGRADE_REQUIRED` | 426 | Mobile app below the minimum version |
| `RATE_LIMITED` | 429 | Rate limit hit (`Retry-After` header set) |
| `SERVICE_UNAVAILABLE` | 503 | Dependency down (readiness, maintenance) |
| `INTERNAL_ERROR` | 500 | Anything unexpected; generic message only |

For a resource that exists but belongs to someone else, return `NOT_FOUND`, not `FORBIDDEN`, so IDs cannot be probed.

## 7. Pagination, filtering and sorting

Helpers live in `src/common/pagination`. The hard maximum page size is **100**; the default is 20.

**Page-based** (admin tables that need totals): `?page=2&pageSize=50` with `pageQuerySchema`. Return `new ApiResult(items, pageMeta(query, total))`, which gives `meta: { page, pageSize, totalItems, totalPages }`. `pageWindow(query)` gives Prisma `skip/take`.

**Cursor-based** (feeds, high-volume or live lists; TRD §6 default): `?cursor=…&limit=50` with `cursorQuerySchema`. The cursor is opaque base64url JSON produced by `encodeCursor({ createdAt, id })` and read back with `decodeCursor(cursor, schema)`; a tampered cursor is `400`, never `500`. Return `meta: { limit, nextCursor }` (`null` on the last page). Order by a unique tiebreaker (`createdAt`, then `id`).

**Sorting:** `?sort=createdAt,-name`, where `-` means descending, with at most 3 fields. `sortSchema(["createdAt", "name"], "-createdAt")` **allow-lists** fields; anything else is `422`. `toOrderBy(sort)` gives Prisma `orderBy`. Sort only on indexed columns.

**Filtering:** flat, named query parameters, each declared in the endpoint's zod schema. There is no generic filter language.
- Enum lists: `?status=OPEN,WON` or `?status=OPEN&status=WON` (`enumListFilter`).
- Free text: `?q=` (`searchSchema`, 1–100 characters).
- Ranges: `?createdFrom=…&createdTo=…` (ISO dates), inclusive from, exclusive to.
- IDs: `?eventId=<uuid>`.

Unknown parameters are dropped by the schema. Never pass client input into `orderBy`, `where` keys or raw SQL without an allow-list.

## 8. Authentication and authorization

**Authentication (ADR-006).** Callers send `Authorization: Bearer <opaque session token>`. The mobile app sends it directly. The web apps keep the token in an HttpOnly cookie and send it server-to-server from their BFFs, so browsers never call the API cross-origin by default. The `Authenticator` provider resolves the token to a `Principal` (`kind`, `id`, effective `permissions`, `sessionId`). Today the provider is `NoSessionAuthenticator`: it authenticates nobody, so protected routes are `401`.

**Authorization (ADR-004, ADR-007): deny by default.** Three global guards run in order: rate limit → `AuthGuard` → `PermissionGuard`. Every route must carry exactly one access policy:
- `@Public()` — no authentication (health, public catalogue, enquiry form).
- `@RequirePermission("crm.leads.read", …)` — authenticated, and holding **every** listed key.

A route with neither is refused with `403` and logged. `test/architecture.test.ts` enumerates every route of every module and fails if one is missing a policy.

**Permission keys:** `<module>.<action>` or `<module>.<resource>.<action>`, lower-case with hyphens inside a segment, no wildcards (for example `crm.leads.read`, `reports.export`). Keys are validated when the decorator is evaluated, so a typo fails at startup. Keep them aligned with the admin-web navigation keys (`apps/admin-web/src/config/navigation.ts`).

**Ownership and scope** (*convention* until RBAC tables land): `/me/*` handlers filter by `principal.id` in the query itself. Scope rules (city, event, department) are applied in services in execution-plan Phase 2. Read the caller with `@CurrentPrincipal()`.

## 9. Idempotency (convention; built with bookings and payments)

POSTs for checkout, payment, refund, coupon redemption and check-in require an `Idempotency-Key` header (UUID). Without it they return `400 IDEMPOTENCY_KEY_REQUIRED`. The first response is stored per (key, principal, route) and replayed for retries with the same body; a reused key with a different body is `409 CONFLICT`. Other writes should be naturally idempotent where possible.

## 10. Rate limiting, proxies and limits

- A global default limit per client IP applies (`RATE_LIMIT_MAX` per `RATE_LIMIT_TTL_SECONDS`, default 120/60 s, in memory). Exceeding it gives `429 RATE_LIMITED` with `Retry-After`. Health probes are exempt (`@SkipThrottle()`).
- Stricter per-route limits use `@Throttle({ default: { limit, ttl } })`. The TRD defaults (OTP 5/15 min, checkout 10/min, enquiry 5/h, …) are applied with those routes, and nginx adds `limit_req` on the same paths.
- The in-memory store is per process. Redis-backed storage arrives with the worker, before more than one API process runs.
- **Client IP:** `TRUST_PROXY` defaults to `false`. Behind nginx on the same host set `loopback`; `true` is refused, because it would let clients spoof `X-Forwarded-For` (the RISK-S04 lesson).
- JSON body limit: `BODY_LIMIT` (default `100kb`; over it is `413`).

## 11. Security headers and CORS

- API responses: `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: no-referrer`, HSTS, COOP/CORP, `Cache-Control: no-store`, no `X-Powered-By`, no ETag (Helmet).
- Swagger UI gets its own, slightly wider CSP (self-hosted scripts and styles only).
- **CORS is off by default.** `CORS_ALLOWED_ORIGINS` is an explicit list of bare origins (`https://` only in production, never `*`). CORS headers are applied before any rejection, so allowed browser clients can read error bodies.

## 12. OpenAPI

- The document is generated from the controllers. Request schemas come from the zod schemas on `@Body/@Query/@Param`; response schemas come from `@ApiOkResponse({ standardSchema: successEnvelope(dataSchema) })` (also `pagedEnvelope`, `cursorEnvelope`).
- Every operation automatically documents `4XX`/`5XX` with the shared `ApiErrorEnvelope` schema.
- Tag controllers with `@ApiTags("<module>")` and give each operation `@ApiOperation({ summary })`.
- It is served at `/api/v1/docs` (UI) and `/api/v1/docs/openapi.json`, **off in production** unless `SWAGGER_ENABLED=true`. `npm run openapi` exports it without a database.

## 13. Logging and correlation

- Structured JSON (pino) on stdout, collected by systemd/journald on the VPS. One access line per request with `reqId`, method, URL, status and timing. Headers and bodies are never logged.
- The correlation ID is taken from a safe incoming `X-Request-Id` (8–128 characters of `[A-Za-z0-9._:-]`, as set by nginx or the BFFs) or minted as a UUID. It is echoed in the response header and the envelope `requestId`, and it is on every log line for the request, including requests rejected before routing.
- Log with Nest's `Logger` (`new Logger(MyService.name)`); `console.*` is lint-banned. Pass errors as `{ err }`. Never log tokens, OTPs, passwords, full card or bank data, or PII beyond IDs.
- 5xx errors are logged at `error` with the stack, on the server only.

## 14. Database access

- `npm run prisma:generate` copies the root `prisma/schema.prisma` to the ignored `apps/api/.prisma/`, rewrites **only** the generator output path, and generates the client into the ignored `apps/api/src/generated/prisma`. It skips generation when nothing changed. **The root schema is never edited by this track** (P1-C5, RISK-G02).
- The API runs **no migrations**, in any environment. Schema changes go through the single migration history once database ownership is decided.
- `PrismaService` connects lazily: the process starts, and `/health/live` answers, even when the database is down; `/health/ready` reports it.
- Use `PrismaService.client` only inside a module's repository/service. Prefer transactions (`$transaction`) for multi-row invariants; inventory and payments follow ADR-008 and ADR-009.

## 15. Health and shutdown

- `GET /api/v1/health/live`: process up (no dependency checks).
- `GET /api/v1/health/ready`: `SELECT 1` within `DATABASE_READY_TIMEOUT_MS`; `503 SERVICE_UNAVAILABLE` with a `details` entry ("database is not configured", "database is unreachable" or "database did not respond in time"). Restrict it to the internal network at nginx.
- On `SIGTERM`/`SIGINT` the server stops accepting connections, finishes in-flight requests, disconnects Prisma and exits; it is forced out after `SHUTDOWN_TIMEOUT_MS`. Keep-alive is 65 s so nginx never reuses a socket the API has closed.

## 16. Coexistence with the Next.js API (strangler migration)

- The website's Next.js routes (`/api/enquiries`, `/api/admin/*`, the legacy marketplace `/api/v1/*`) **keep serving** until each replacement is built, tested and **separately approved**. Nothing in this phase changes or proxies them.
- The two `/api/v1` namespaces are separated by **hostname** (website host vs the `api.` host, D13, RISK-T11), and they have separate OpenAPI documents.
- A route is ported by building the new endpoint in its module, testing it against the same contract (status codes, error codes, `fields`), switching clients one at a time, and retiring the old route only with the website owner's agreement (P1-C6).

## 17. Open items

| Item | Blocker / next step |
|---|---|
| Runtime use of `@lp/contracts` | The package ships `.ts` sources. It needs a build step or compiled output before `apps/api` can import it at runtime; this is a shared-package change that needs both tracks' agreement (RISK-G05). |
| Sessions, RBAC tables, audit trail | Execution-plan Phase 2 (identity, auth and RBAC). Needs P1-C5 for any new table. |
| Redis (rate-limit store, queues) | With `apps/worker` (Milestone 1.5). |
| Idempotency store | With bookings and payments (Phase 5). |
| CI | Milestone 1.9. `npm run verify` already includes the API. |
| Deployment (systemd unit, nginx `api.` host) | Milestone 1.8 templates; deployment needs separate approval. |

## 18. Checklist for a new endpoint

1. Put it in the owning module; touch other modules only through their `index.ts`.
2. Choose the path by audience (`public`, `me`, `admin`, `webhooks`), `version: "1"`.
3. Add `@Public()` or `@RequirePermission(...)`.
4. Declare zod schemas for every body, query and param; use the list helpers for lists.
5. Return data (or `ApiResult` for `meta`); throw `ApiException` with a documented code.
6. Document the response with `@ApiOkResponse({ standardSchema: … })`, plus `@ApiTags` and `@ApiOperation`.
7. Add rate limits and `Idempotency-Key` if the route needs them.
8. Write tests: success, validation `422`, `401`, `403`, `404`, and the module's business rules.
9. Run `npm run verify`.

# API Development Guide (`apps/api`)

**Prepared:** 2026-12-19 · Release 1, founder "Phase 3 — NestJS Backend Foundation" (D21) · **Updated:** 2026-12-20 for "Phase 4 — Staff Authentication and RBAC" (D22) · **Status:** awaiting founder review.

This guide is the contract for everyone who adds code to `apps/api`. It turns TRD §6, ADR-004 (modules), ADR-005 (database), ADR-006 (sessions) and ADR-007 (permissions) into concrete rules. Every rule here is either enforced in code or checked by a test, except where it says *convention*.

---

## 1. What exists today

| Area | State |
|---|---|
| Runtime | NestJS 12.7 on Express 5, Node ≥ 24.7 (built-in Argon2id), TypeScript compiled by `tsc` to ESM (`module: nodenext`). No Nest CLI, no Jest. |
| Modules | 19 domain modules (§3). `health`, `auth`, `users`, `rbac`, `audit`, `catalogue`, `events`, `media`, `cms`, `enquiries`, `crm`, `operations`, `bookings`, `payments`, `tickets`, `notifications`, `support` and `reports` have routes; `settings` is an empty boundary. |
| Auth | **Staff authentication and RBAC are built (D22).** Sign-in, MFA, sessions, invitations, roles, overrides, scopes and audit (§8). Customer sign-in is not ported yet (D8). |
| Catalogue and CMS | **Built (D23).** Cities, categories, tags, venues, media library, events with schedule, gallery, ticket types and a review and publish workflow, CMS pages, banners, FAQs and testimonials, and a read-only public API. Reference: `CATALOGUE_CMS_API.md`. Ticket types also show held, sold and available seats (D25). |
| Enquiries, CRM and operations | **Built (D24).** Enquiry triage, assignment and conversion; customer profiles with duplicate detection and merge; the lead pipeline; proposals with revisions; notes, follow-ups and private files; managed-event projects with team, tasks, run sheet, budget, expenses and incidents. Reference: `CRM_OPERATIONS_API.md`. No payment processing. |
| Bookings and payments | **Built in test mode (D25).** Guest and staff bookings with seat holds, expiry and cancellation; a payment gateway port with a **fake gateway only**; signed, idempotent webhooks; reconciliation and issues. Totals are base prices (fee and GST 0, provisional). No real gateway (D6), fees, GST or refunds (D11). Reference: `BOOKINGS_PAYMENTS_API.md`. |
| Tickets and check-in | **Built (D26).** One ticket per seat, issued when a booking is confirmed. QR codes hold an opaque 256-bit token, stored only as a hash. Staff can cancel, reissue and show QR codes (audited). The gate check-in API is online only, with a 4-hour window, single admission, a log of every scan, undo, and attendance reports. Reference: `TICKETING_CHECKIN_API.md`. |
| Notifications and support | **Built (D27).** A notification engine with templates, validated variables, a database-backed queue (BullMQ when `REDIS_URL` is set), retries, delivery logs, rate limits and monitoring; e-mail through SMTP (dev outbox in development); SMS and push behind fake providers, locked. Booking, payment, ticket, cancellation, reconciliation and support e-mails. Support tickets from the contact form, booking links and staff, with replies, internal notes, assignment, escalation and resolution. Reference: `NOTIFICATIONS_SUPPORT_API.md`. |
| Reports | **Built (D28).** The dashboard, event, booking, finance (recorded facts only), CRM and operations reports, and ten audited CSV exports without customer contact details, all live SQL over read-only `report_*` views, IST days, at most 366 days a range and 50,000 rows an export. Reference: `REPORTING_API.md`. |
| Database | Prisma client generated from the shared root `prisma/schema.prisma`. The staff tables (D22), the catalogue and CMS tables (D23), the CRM and operations tables (D24), the booking and payment tables (D25), the ticket and check-in tables (D26) the notification and support tables (D27) and the report views and indexes (D28) are additive sections, each with one migration, applied by the database owner, **never by the API**. |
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

**Staff authentication (ADR-006, D22).** All routes are under `/api/v1/admin/auth`:

| Route | Policy | Purpose |
|---|---|---|
| `POST login` | public | Email and password. The answer is `AUTHENTICATED` (with tokens), `MFA_REQUIRED` or `MFA_ENROLMENT_REQUIRED` (with a 5 or 15 min `challengeToken`). |
| `POST mfa/verify` | public | A TOTP `code`, or one `recoveryCode`. |
| `POST mfa/enrol/start`, `mfa/enrol/confirm` | public | Mandatory first set-up: a secret and `otpauthUri`, then one code. Confirming returns tokens and 10 recovery codes, shown once. |
| `POST refresh` | public | Rotates the refresh token. Reuse after the 10 s grace window revokes the session (401 `SESSION_EXPIRED`). |
| `POST logout`, `GET session`, `POST password/change` | self-service | Signed-in staff only. `session` returns the staff member, role keys, `isSuperAdmin` and effective permissions. |
| `POST password/forgot`, `password/reset` | public | The same answer whether or not the account exists. A reset revokes every session. |
| `POST invitations/inspect`, `invitations/accept` | public | Single-use invitation link (72 h). Accepting sets the first password. |

**Tokens.** All tokens are opaque: 256 random bits with a type prefix (`lpsa_` access, `lpsr_` refresh, `lpsc_` MFA challenge, `lpsi_` invitation, `lpsp_` reset).

- Only HMAC-SHA256 hashes are stored, each under a sub-key derived from `STAFF_AUTH_SECRET`.
- TOTP secrets are AES-256-GCM encrypted with `STAFF_MFA_ENCRYPTION_KEY`.
- A TOTP time step is accepted only once.
- Callers send `Authorization: Bearer lpsa_…`; admin-web does this server to server.
- Sessions: access 15 min, idle 30 min (sliding), absolute 12 h.

**Account protection.**

- Five failed sign-in steps (password or MFA) lock the account for 15 min.
- An unknown email, a wrong password, a locked account and an inactive account all answer the same `401 INVALID_CREDENTIALS`, with one Argon2id verification each so timings match.
- Per-IP throttles apply on top (D22.3). Behind nginx, set `TRUST_PROXY=loopback`; admin-web forwards the client IP.

**Authorization (ADR-004, ADR-007): deny by default.** Three global guards run in order: rate limit → `AuthGuard` → `PermissionGuard`. Every route carries exactly one access policy:

- `@Public()`: no authentication.
- `@SelfService()`: any signed-in staff member, acting on themselves only.
- `@RequirePermission("rbac.users.read", …)`: the caller must hold **every** listed key, at some scope.
- `@RequireAnyPermission("events.read", "catalogue.manage")`: the caller must hold **at least one** of two or more keys (D23.8). Use it only for reads of shared reference data; every write names exactly one permission. A route may not combine it with `@RequirePermission()` (architecture test).

A route with no policy is refused with `403` and logged. `test/architecture.test.ts` fails when a route has no policy or names a key missing from the registry (`src/modules/rbac/permission-registry.ts`). A `403` to a signed-in caller is written to the audit log.

**Evaluation order** (`rbac/evaluator.ts`, pure and unit-tested):

1. An inactive account, or one with MFA unsatisfied, is denied.
2. Super Admin (by its flag) is allowed.
3. An explicit DENY override wins.
4. No grant is a deny.
5. The resource must fall within the grant's scope.

Scopes are `GLOBAL`, `DEPARTMENT`, `CITY`, `EVENT` (from `staff_access_scopes`), `ASSIGNED_LEAD` and `OWNED_RECORD`. In services:

- **Single resources:** call `AuthzService.assertScope(principal, key, resource)` after loading the resource. Out of scope gives `404` (existence is not revealed); an explicit deny gives `403`.
- **Lists:** call `AuthzService.scopeFilter(principal, key)` and apply it **in the database query**.
- **Creating into a scope:** when the caller names the scope themselves (for example an event's city), refuse an out-of-scope value with `403` and detail `OUT_OF_SCOPE`. Do not answer `404`, because the caller chose the city (D23.6).
- **Record-based scopes** (CRM and operations, D24.5): each module states what `ASSIGNED_LEAD` and `OWNED_RECORD` mean for its records, with `scopeWhere()` from the crm module index (for example: a lead assigned to the caller, or a lead the caller created). Shared sub-records such as notes and files ask the owning module through the `CrmSubjects` registry instead of reading its tables (D24.10).

**Content workflows** (events and CMS, D23):

- Rows that staff edit concurrently carry a `version`. Writes send the version they edited and update with `WHERE id = … AND version = …`. A miss returns `409 CONFLICT` with detail `STALE_VERSION` (`staleVersion()` in `common/http`).
- Lifecycle steps are separate `POST …/<action>` routes with `@HttpCode(200)`, each with its own permission. A step from the wrong state returns `409` with detail `INVALID_TRANSITION`.
- Editing live content also needs the publish permission.
- Field-level business-rule failures use `invalidFields({ field: message })`, so admin-web can show them next to the input.

**Access administration rules** (enforced in `users` and `rbac` services, tested in `test/staff-security.test.ts`):

- No self-administration (`SELF_ACTION`).
- Only a Super Admin acts on or grants Super Admin (`SUPER_ADMIN_ONLY`).
- Delegation ceiling: you can grant or remove only what you hold, at no wider scope (`DELEGATION_CEILING`).
- The last active Super Admin is protected (`409`, `LAST_SUPER_ADMIN`, under `FOR UPDATE` locks).
- Every mutation needs a `reason` (5–500 characters) and writes an `admin_audit_logs` row in the same transaction.
- After commit the service publishes `staff.access-changed`. The `auth` module then revokes the affected sessions, and `users` bumps `permissions_version`.

**Permission keys:** `<module>.<action>` or `<module>.<resource>.<action>`, lower-case with underscores inside a segment (for example `rbac.users.mfa_reset`), no wildcards.

- Keys are validated when the decorator is evaluated.
- Add a key to the registry in the same change as the first route that requires it; that is when `npm run seed:rbac` syncs it.
- Never rename or reuse a key; deprecate it instead.
- Keep keys aligned with `apps/admin-web/src/config/navigation.ts`.

**One-off commands** (after `npm run build -w api`; `DATABASE_URL` from the environment or `apps/api/.env`):

- `seed:rbac`: syncs the registry and the role templates. Idempotent; it never changes grants.
- `seed:super-admin`: creates the first Super Admin. Interactive, hidden password; refused when an active Super Admin already exists.
- `seed:rbac-draft-matrix`: a dry run by default. `--apply` needs `--approved-by` and `--decision` (D9).

## 9. Idempotency

POSTs for checkout, payment, refund, coupon redemption and check-in require an `Idempotency-Key` header (UUID). Without it they return `400 IDEMPOTENCY_KEY_REQUIRED`. The first response is stored per (key, principal, route) and replayed for retries with the same body; a reused key with a different body is `409 CONFLICT`. Other writes should be naturally idempotent where possible.

**Built so far (D25.5):** booking creation. The key is kept on the booking itself as SHA-256 over channel, caller and key, beside a hash of the normalised request: a retry returns the same booking (`replayed: true`), and a reused key with another request is `409 CONFLICT` with detail `IDEMPOTENCY_KEY_REUSED`. Staff forms send the key in the body (`idempotencyKey`), one per rendered form. Gateway webhooks are idempotent on the gateway's event ID. A general store for refunds and check-in comes with those modules.

**Check-in (D26.4):** scans take no key. A repeated scan cannot admit twice: it is answered `DUPLICATE` and logged, so the gate scanner may retry freely.

## 10. Rate limiting, proxies and limits

- A global default limit per client IP applies (`RATE_LIMIT_MAX` per `RATE_LIMIT_TTL_SECONDS`, default 120/60 s, in memory). Exceeding it gives `429 RATE_LIMITED` with `Retry-After`. Health probes are exempt (`@SkipThrottle()`).
- Stricter per-route limits use `@Throttle({ default: { limit, ttl } })`. The TRD defaults (OTP 5/15 min, checkout 10/min, enquiry 5/h, …) are applied with those routes, and nginx adds `limit_req` on the same paths.
- The in-memory store is per process. Redis-backed storage arrives with the worker, before more than one API process runs.
- **Client IP:** `TRUST_PROXY` defaults to `false`. Behind nginx on the same host set `loopback`; `true` is refused, because it would let clients spoof `X-Forwarded-For` (the RISK-S04 lesson).
- JSON body limit: `BODY_LIMIT` (default `100kb`; over it is `413`).
- Only JSON bodies are accepted, except for two routes, listed in `RAW_UPLOAD_ROUTES` in `app.setup.ts`. `POST /api/v1/admin/crm/attachments` takes a raw PDF or image the same way (D24.9). `POST /api/v1/admin/media` takes the **raw image bytes** (`image/jpeg`, `image/png`, `image/webp` or `application/octet-stream`), up to `MEDIA_MAX_BYTES`. The service then reads the real type and dimensions from the bytes (`media/image-sniff.ts`). Add any new raw-body route to that exemption in `app.setup.ts` explicitly, never by widening the content-type rule.
- **Object storage:** modules store files through the `ObjectStorage` port (`OBJECT_STORAGE`, `src/infrastructure/storage/`), never the file system directly. The local-disk driver is for development; production and staging refuse to start with `MEDIA_STORAGE=local` (D15). `MEDIA_STORAGE=s3` uses `S3Storage` (`@aws-sdk/client-s3`, D30.3): keys are `<S3_KEY_PREFIX>/<key>`, a missing object reads as `null`, and `check()` (HeadBucket) feeds readiness. Live test: set `TEST_S3_*` and run `test/storage-s3.test.ts`.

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

- `npm run prisma:generate` copies the root `prisma/schema.prisma` to the ignored `apps/api/.prisma/`, rewrites **only** the generator output path, and generates the client into the ignored `apps/api/src/generated/prisma`. It skips generation when nothing changed.
- This track changes the root schema **additively only** (D22): appended models plus one new migration folder, never an edit to an existing model or migration. The website owner reviews each change before merge.
- The API runs **no migrations**, in any environment. The database owner applies migrations with the root Prisma CLI after review.
- Tests run every migration on PGlite (`test/support/database.ts`), never on a shared database. With `TEST_POSTGRES_URL` set to a disposable server they run on real PostgreSQL instead, one new database per suite (D29).
- Every API connection runs in UTC (`-c TimeZone=UTC`, D29.1): never rely on the server's time zone; use `AT TIME ZONE 'Asia/Kolkata'` in SQL for IST days.
- Pool settings: `DATABASE_POOL_MAX` (10) and `DATABASE_POOL_TIMEOUT_MS` (10 s wait for a connection); interactive transactions wait as long and may run 15 s. An exhausted pool answers 503 + Retry-After (D29.2, D29.4).
- Report SQL goes through `ReportGate` (D29.3): at most `REPORT_MAX_CONCURRENT_QUERIES` statements at once, so reports cannot starve bookings or check-in. New report queries must use `ReportsService.rows()` or `gate.run()`.
- `PrismaService` connects lazily: the process starts, and `/health/live` answers, even when the database is down; `/health/ready` reports it.
- Use `PrismaService.client` only inside a module's repository/service. Prefer transactions (`$transaction`) for multi-row invariants; inventory and payments follow ADR-008 and ADR-009.

## 15. Health and shutdown

- `GET /api/v1/health/live`: process up (no dependency checks).
- `GET /api/v1/health/ready`: `SELECT 1` within `DATABASE_READY_TIMEOUT_MS`; `503 SERVICE_UNAVAILABLE` with a `details` entry ("database is not configured", "database is unreachable" or "database did not respond in time"). Since D30.4 it also checks Redis (when `REDIS_URL` is set) and object storage, each time-boxed ("redis is unreachable", "storage is unreachable"). Restrict it to the internal network at nginx.
- The worker (`APP_ROLE=worker`, `dist/worker.js`) has no HTTP API; it answers `GET /health/live` and `/health/ready` on `WORKER_HEALTH_HOST:WORKER_HEALTH_PORT` (loopback, default 4101). With `APP_ROLE=api` the API runs no notification consumer and no hold sweep (D30.2).
- On `SIGTERM`/`SIGINT` the server stops accepting connections, finishes in-flight requests, disconnects Prisma and exits; it is forced out after `SHUTDOWN_TIMEOUT_MS`. Keep-alive is 65 s so nginx never reuses a socket the API has closed.

## 16. Coexistence with the Next.js API (strangler migration)

- The website's Next.js routes (`/api/enquiries`, `/api/admin/*`, the legacy marketplace `/api/v1/*`) **keep serving** until each replacement is built, tested and **separately approved**. Nothing in this phase changes or proxies them.
- The two `/api/v1` namespaces are separated by **hostname** (website host vs the `api.` host, D13, RISK-T11), and they have separate OpenAPI documents.
- A route is ported by building the new endpoint in its module, testing it against the same contract (status codes, error codes, `fields`), switching clients one at a time, and retiring the old route only with the website owner's agreement (P1-C6).

## 17. Open items

| Item | Blocker / next step |
|---|---|
| Runtime use of `@lp/contracts` | The package ships `.ts` sources. It needs a build step or compiled output before `apps/api` can import it at runtime; this is a shared-package change that needs both tracks' agreement (RISK-G05). |
| Customer sign-in (OTP, refresh for mobile) | D8, execution-plan Phase 2 (customer half). |
| Email provider | D7. The SMTP adapter is built (D27); the provider account, SPF, DKIM and DMARC are not (RISK-NS02). Production refuses to start with `EMAIL_TRANSPORT=dev-outbox`. |
| Step-up re-authentication, CSRF token in admin-web | D22.12–13, RISK-S13: with the first financial actions. |
| Concurrency tests on real PostgreSQL | CI (Milestone 1.9), RISK-T14. |
| Redis (rate-limit store, queues) | With `apps/worker` (Milestone 1.5). |
| Idempotency store | Bookings keep their key on the order (D25.5), and ticket issuing is idempotent per order (D26). A general store comes with refunds. |
| Offline check-in | Not approved (D10, D26). The online scanner has a paper fallback (RISK-QR05). |
| QR secret rotation | RISK-QR06: changing `TICKET_QR_SECRET` voids every issued code; a grace-period rotation is not built. |
| Real payment gateway | D6. Only the fake gateway exists, and production refuses it. Add a provider behind `PaymentProvider` (`src/modules/payments/payment-provider.ts`) and its webhook path in `PAYMENT_WEBHOOK_PATHS`. |
| Fees, GST, refunds | D11, after the CA review. Bookings record fee and GST as 0 and mark totals provisional. |
| Scheduled reconciliation and alerts | RISK-T03: reconciliation runs on demand today. |
| S3 storage driver | RISK-T16: needed before the first API deployment that serves media. |
| Full-text event search | RISK-SC02: `contains` today (D23.10). |
| Validate CITY and EVENT scope IDs on assignment | RISK-S15. |
| CI | Milestone 1.9. `npm run verify` already includes the API. |
| Deployment (systemd unit, nginx `api.` host) | Milestone 1.8 templates; deployment needs separate approval. |

## 18. Checklist for a new endpoint

1. Put it in the owning module; touch other modules only through their `index.ts`.
2. Choose the path by audience (`public`, `me`, `admin`, `webhooks`), `version: "1"`.
3. Add `@Public()`, `@RequirePermission(...)` or, for shared read-only reference data, `@RequireAnyPermission(...)`.
4. Declare zod schemas for every body, query and param; use the list helpers for lists.
5. Return data (or `ApiResult` for `meta`); throw `ApiException` with a documented code.
6. Document the response with `@ApiOkResponse({ standardSchema: … })`, plus `@ApiTags` and `@ApiOperation`.
7. Add rate limits and `Idempotency-Key` if the route needs them.
8. Write tests: success, validation `422`, `401`, `403`, `404`, and the module's business rules.
9. Run `npm run verify`.

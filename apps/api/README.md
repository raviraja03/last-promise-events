# apps/api: Last Promise Events API

NestJS 12 modular monolith (ADR-004) for Release 1. It serves the versioned JSON API at `/api/v1` for the admin web app, the customer website (through its BFF) and the mobile app.

**Status:** foundation (D21) plus **staff authentication and RBAC** (founder "Phase 4", D22). It has not been deployed. The website's existing Next.js API routes are unchanged and remain the live API.

**Built for staff:**

- password sign-in (Argon2id), TOTP MFA and recovery codes
- rotating sessions
- invitations and password reset (to a development email outbox)
- roles, grants, overrides, scopes and the append-only audit log

**Requirements and setup:**

- Node ≥ 24.7.
- First run, against a database the owner has migrated: `npm run build`, then `npm run seed:rbac` and `npm run seed:super-admin` (interactive).
- Tests run on an in-memory PGlite with every migration applied; `npm test` needs no database.

**Read first:** [`docs/architecture/API_DEVELOPMENT_GUIDE.md`](../../docs/architecture/API_DEVELOPMENT_GUIDE.md), which covers the conventions, error codes, pagination, auth and the new-endpoint checklist.

## Quick start

```bash
# from the repository root
npm ci
cp apps/api/.env.example apps/api/.env     # optional; defaults work without a database
npm run api:dev                            # http://127.0.0.1:4000/api/v1/health/live
```

Swagger UI: `http://127.0.0.1:4000/api/v1/docs` (off in production unless `SWAGGER_ENABLED=true`).

## Scripts (`npm run <script> --workspace apps/api`)

| Script                              | Purpose                                                                                   |
| ----------------------------------- | ----------------------------------------------------------------------------------------- |
| `dev`                               | Generate the Prisma client, then `tsc --watch` + `node --watch`                           |
| `build` / `start`                   | Compile to `dist/` / run `dist/main.js`                                                   |
| `typecheck`, `lint`, `format:check` | Static checks                                                                             |
| `test`                              | Compile and run unit and HTTP tests with `node --test` (no database needed)               |
| `openapi`                           | Build and write `openapi.json`                                                            |
| `prisma:generate`                   | Generate the client read-only from the root `prisma/schema.prisma` (skips when unchanged) |

## What is in place

- **Config:** zod-validated environment (`src/config`). The process refuses to start on errors, and messages never contain values.
- **Pipeline:** `/api/v1` URI versioning; success and error envelopes; Standard Schema (zod) validation → `422 VALIDATION_FAILED` with `fields`; JSON-only bodies with a size limit.
- **Security:** Helmet (strict CSP for JSON), CORS allow-list (off by default), rate limiting (`429` + `Retry-After`), no proxy trust by default.
- **Auth:** global `AuthGuard` + deny-by-default `PermissionGuard`, with `@Public()` / `@RequirePermission()`.
- **Observability:** pino JSON logs with correlation IDs (`X-Request-Id`).
- **Database:** Prisma client generated from the shared schema. The staff tables are an additive section and migration (D22) that the database owner applies; the API itself never migrates. Lazy connection.
- **Probes:** `/api/v1/health/live` and `/api/v1/health/ready` (`503` when the database is unavailable).
- **Shutdown:** graceful shutdown with a timeout.
- **Modules:** 19 domain module boundaries in `src/modules`. Architecture tests enforce index-only imports and an access policy on every route.

## Ownership

This app belongs to the Admin/API track (`docs/architecture/OWNERSHIP_AND_CLEANUP_AUDIT.md` §5). It must not change the website (repository root) or `apps/mobile`. The root Prisma schema is read, never written, until database ownership (P1-C5) is decided.

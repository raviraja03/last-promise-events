# Architecture — Last Promise Consumer & Partner Platform

**Date:** 2026-12-16
**Status:** Proposed. Items marked ⚠ need approval before they are implemented.

## 1. Principles

1. **One backend.** The existing Next.js app (repository root) is the only backend.
   - Mobile apps call it over HTTPS at `/api/v1/*`.
   - No Supabase, no second API service, no direct database access from apps.
2. **The website does not move.** The web app stays at the repository root with its current `package.json`, lockfile, build and deploy commands. Nothing in this plan changes how the website is built or deployed.
3. **Two independently deployable apps.**
   - `apps/mobile` is the Consumer app, "Last Promise".
   - `apps/partner` is the Vendor app, "Last Promise Partner".
   - Each has its own bundle ID, EAS project, version and release cadence.
4. **Share source, not runtime.** Shared code lives in `packages/*` as plain TypeScript source, compiled by whichever app imports it.
5. **The server is the authority.**
   - Roles, business membership, verification status and resource ownership are derived on the server for every request.
   - The client only *displays* what `/api/v1/me` returns.
6. **npm everywhere.** No yarn or pnpm. Each app keeps its own lockfile.
7. **No dependency upgrades as a side effect.** New dependencies are added only where the stack requires them (React Hook Form, `@hookform/resolvers`, zod in the apps) and are pinned to versions compatible with what is already installed.

## 2. Repository layout (target)

```text
lastpromiseevents/                 # Git root — ALSO the web app (unchanged)
├─ src/                            # Next.js app + backend (route handlers)
│  ├─ app/api/v1/…                 # NEW versioned mobile/web API
│  ├─ server/                      # NEW server-only domain modules
│  │  ├─ auth/                     #   sessions, password, tokens, guards
│  │  ├─ authz/                    #   policies: canManageBusiness(), …
│  │  ├─ businesses/ catalog/ events/ enquiries/
│  │  ├─ quotations/ bookings/ messaging/ notifications/ reviews/ media/
│  │  └─ http/                     #   envelope, errors, pagination, idempotency
│  └─ …existing (lib/, features/, components/ unchanged)
├─ prisma/                         # schema + additive migrations
├─ packages/                       # NEW shared source packages (no build step)
│  ├─ brand/        @lp/brand        tokens (color, type, spacing, radius), logo asset paths
│  ├─ contracts/    @lp/contracts    zod schemas + inferred types for /api/v1 (request/response)
│  ├─ api-client/   @lp/api-client   typed client over fetch: auth header, envelope, errors, retries
│  ├─ mobile-core/  @lp/mobile-core  session store, SecureStore adapter, QueryClient provider, auth hooks
│  ├─ ui-native/    @lp/ui-native    RN primitives: Screen, Button, TextField, Card, states, Logo
│  └─ utils/        @lp/utils        money (paise), dates, phone normalisation, references
├─ apps/
│  ├─ mobile/                      # Consumer app (existing; path kept to avoid churn)
│  └─ partner/                     # NEW Vendor app
└─ docs/mobile/                    # this documentation set
```

**Why the folder names stay put.** `apps/mobile` is not renamed to `apps/consumer`: the rename adds churn and gains nothing. Each app's display name and bundle ID carry the identity.

### 2.1 How packages are consumed: Option B (implemented in M1, 2026-12-16)

Use **source packages with path aliases**, with no npm workspaces.

| Consumer | Mechanism |
|---|---|
| Web (root) | **Not wired yet.** The root `tsconfig.json` excludes `apps` and `packages`, and the root ESLint ignores both, so the website build is unaffected. In M2, add `"@lp/contracts"` and `"@lp/utils"` to the root `paths`; Turbopack resolves tsconfig paths, and `zod` resolves from the root `node_modules`. The web test runner (`node --experimental-strip-types`) does not read tsconfig paths, so server tests must import server modules, not `@lp/*` directly, or the runner needs a loader. |
| Consumer app (`apps/mobile`) | See the details below. |

How the Consumer app resolves the packages:
- **TypeScript.** `tsconfig.json` `paths` maps each `@lp/*` name to `../../packages/<name>/src/index.ts`, plus `@lp/brand/assets/*`. It also maps the peer libraries the packages import (`react`, `react/*`, `react-native`, `zod`, `zustand`, `@tanstack/react-query`, `expo-secure-store`, `react-native-safe-area-context`) to the **exact type entry files the app itself resolves**. Without this, TypeScript resolves those imports upward from `packages/` into the website's `node_modules`.
- **Metro.** `metro.config.js` adds `../../packages` to `watchFolders` and limits `nodeModulesPaths` to the app's `node_modules`. A `resolveRequest` hook resolves every bare import made *from* `packages/` as if it came from the app, so there is one copy of each library.
- **Lint.** `npm run lint` also lints `packages/` with the Expo rules (`packages/eslint.config.mjs`).

Verified on 2026-12-16:
- The iOS and Android export bundles contain exactly one `react`, `react-native`, `zustand`, `@tanstack/query-core` and `react-native-safe-area-context`, and nothing from the website's `node_modules`.
- `tsc --listFiles` loads nothing from outside the app except `packages/*/src`.

The Partner app (M4) will copy the same three settings.

Rules for packages:
- **No dependencies of their own.** Third-party imports (zod, react, react-native, expo-secure-store, @tanstack/react-query, zustand) are *peer* dependencies, installed by each app at the same major version as the web app. For example, zod 4 must match in all three.
- **Platform-specific packages.** `@lp/ui-native` and `@lp/mobile-core` are mobile-only. The web must never import them.
- **Server-free contracts.** `@lp/contracts` and `@lp/utils` must be pure TypeScript, with no Node or React Native APIs.

Why Option B:
- **Root lockfile and deploy untouched.** `npm ci` on the web server still installs only web dependencies.
- **Reversible.**
- **No duplicate-React problems.** Hoisting React Native and Next into one `node_modules` would cause them.

### 2.2 Option A, npm workspaces (later, ⚠ approval)

`"workspaces": ["apps/*", "packages/*"]` in the root `package.json` gives one lockfile and real `@lp/*` package names. The cost:
- The root `npm ci` on the production web server would install Expo and React Native too.
- React and react-native-* versions must be identical across apps.
- The web app ideally moves to `apps/web`.

Revisit only when the web app is ready to move, which needs explicit approval.

## 3. Mobile application architecture (both apps)

```text
apps/<app>/src/
  app/                 Expo Router routes only (thin; compose feature screens)
  features/<feature>/  api/ (query + mutation hooks), screens/, components/, forms/ (RHF + zod), model/
  shared/              app-specific glue (env, providers composition) — generic parts move to packages
```

| Concern | Choice | Rule |
|---|---|---|
| Routing | Expo Router (file-based, typed routes, `Stack.Protected`) | Route guards come from session state *and* server-provided capabilities, never from local flags. |
| Server state | TanStack Query | Query keys are namespaced per feature, e.g. `['enquiries', 'list', filters]`. Cursor pagination uses `useInfiniteQuery`. Mutations invalidate the matching keys. |
| Client state | Zustand | Session status, the currently selected business (partner) and UI preferences only. Never server data. |
| Forms | React Hook Form + `zodResolver` | The *same* schema from `@lp/contracts` that the server validates with. Server `fields` errors are mapped back to `setError`. |
| Validation | zod 4 | Shared schemas. The server always re-validates. |
| Secure storage | `expo-secure-store` | Session token only. Nothing else sensitive stays on the device. |
| Networking | `@lp/api-client` | Adds `Authorization: Bearer`, plus `X-Client` (`consumer@1.2.0 ios`) and `Idempotency-Key` for creates. On `401` it clears the session and redirects to Welcome; on `426` it shows a forced-upgrade screen. |
| Theming | `@lp/brand` + `@lp/ui-native` | Dark charcoal and champagne, matching the welcome screen and website. Outfit and Manrope bundled via `expo-font` (font licence permits it; both are SIL OFL). |
| Errors | Root `ErrorBoundary` (exists) | Per-screen `ErrorState` with retry. Crash reporting (Sentry or similar) is a later decision. |
| Push | `expo-notifications` | Token registered via `POST /api/v1/devices` after login. The payload carries IDs only, no personal data. |
| Deep links | Schemes `lastpromise://` and `lastpromisepartner://` | Universal and App Links on `lastpromiseevents.com` come later and need `apple-app-site-association` and `assetlinks.json` served by the website. |
| Builds | EAS Build + EAS Submit | Profiles: `development`, `preview` (internal), `production`. |
| OTA | EAS Update | Separate channels per app. Only JS-compatible changes go out this way. `runtimeVersion` policy `appVersion`. |

**App identity (proposed; ownership to confirm, MB5):**

| | Consumer | Partner |
|---|---|---|
| Name | Last Promise | Last Promise Partner |
| iOS bundle / Android package | `com.lastpromise.app` | `com.lastpromise.partner` |
| Scheme | `lastpromise` | `lastpromisepartner` |
| Icon | final logo on `#252322` | same logo with a "Partner" variant. Needs design approval; do not alter the logo itself. |

## 4. Backend architecture (inside the existing Next.js app)

```text
Route handler (src/app/api/v1/**/route.ts)
  → http.handle(): request id, JSON body limit, rate limit, error envelope
  → auth.requireSession(request)            # bearer token → user (+ platform role)
  → contracts.<op>.request.parse(body)      # zod from @lp/contracts
  → domain service (src/server/<module>)    # business rules, transactions
  → authz policy inside the service          # e.g. requireBusinessRole(userId, businessId, ['OWNER','MANAGER'])
  → Prisma (single client from src/lib/prisma.ts)
  → contracts.<op>.response shape → envelope
```

1. **Bearer authentication for `/api/v1`.** Mobile routes use `Authorization: Bearer <token>`.
   - Cookies are not used for `/api/v1`, so no CSRF or origin check is needed there.
   - The existing cookie and origin checks for `/admin` stay exactly as they are.
2. **CORS.** Native apps don't send CORS preflights. `/api/v1` sends no CORS headers until a browser client needs it.
3. **Edge rules in `proxy.ts`.** Any `/api/v1` edge rules go into the existing Next 16 `proxy.ts` convention. Read `node_modules/next/dist/docs/` before touching it.
4. **Rate limiting.** It reuses `rate_limit_buckets`. IP derivation must first be fixed through launch task T6 (`TRUSTED_IP_HEADER`). Login is limited per account and per IP; registration and password reset per IP and per email.
5. **Idempotency.** `Idempotency-Key` on create endpoints (enquiries, quotations, bookings, messages) reuses the existing HMAC idempotency approach.
6. **Background work.**
   - No queue in phase 1.
   - Notification fan-out (database row, then Expo Push) runs after the transaction commits, best-effort, with a retry sweep from the cron endpoint planned in launch task T10 (`CRON_SECRET`).
   - Introduce a queue only when volume requires it.
7. **Media.**
   - Upload flow: `POST /api/v1/uploads` returns a pre-signed PUT URL to S3-compatible storage. The client uploads, then calls `POST /api/v1/uploads/{id}/complete`; the server checks size and MIME.
   - Public bucket: portfolio and logos.
   - Private bucket: verification documents, served through short-lived signed GET URLs to admins only.
8. **Admin.**
   - Phase 1 keeps the existing environment-based admin for the website inbox.
   - Vendor verification review needs admin screens. Add them under `/admin/verifications`, gated by a `users.platform_role = 'ADMIN'` session.
   - Later, migrate the environment-based admin into `users` with `platform_role = 'ADMIN'` and retire `admin_sessions`, in a reviewed migration.

## 5. Identity and authorisation

### 5.1 Model

```text
User (one per person, one email) ─┬─ platform_role: USER | SUPPORT | ADMIN      (server-set only)
                                  ├─ UserProfile (consumer-facing profile)
                                  ├─ UserSession * (one per device/app; opaque token, hashed)
                                  └─ BusinessMember * ── Business ── verification_status
                                         role: OWNER | MANAGER | STAFF
                                         status: INVITED | ACTIVE | REMOVED
```

- **Being a consumer** is implicit: every active user can use the Consumer app.
- **Being a vendor** means having at least one `ACTIVE` membership in a business. The Partner app shows the business registration flow when there are none.
- **Being both** is supported by design. One account and one password work in both apps; sessions are separate per app because the session row records `app`.
- **Administrators** are users with `platform_role = ADMIN`, granted only by a database or admin operation, never by any API a user can call.

### 5.2 Sessions

- **Token.** On login the server generates 32 random bytes (base64url) and stores `HMAC-SHA256(USER_SESSION_SECRET, token)` in `user_sessions.token_hash`, the same pattern as `admin_sessions`.
- **Lifetime.** Sliding 30-day idle expiry and a 180-day absolute expiry. `last_used_at` updates at most once an hour.
- **Revocation.** Logout revokes the current session. Password change or reset revokes all sessions. Admins can suspend a user, which revokes all their sessions.
- **No JWTs.** A database lookup per request is acceptable at this scale and gives instant revocation. Revisit if it ever shows up in profiling.
- **Storage.** The token lives only in SecureStore.

### 5.3 Authorisation rules (server)

| Resource | Read | Write |
|---|---|---|
| Own user and profile | self | self |
| Business (public profile) | anyone, if `status = ACTIVE` and `verification_status = VERIFIED` | OWNER, MANAGER |
| Business members | members | OWNER (MANAGER may invite STAFF) |
| Services and portfolio | public if published, otherwise members | OWNER, MANAGER |
| Verification submission | OWNER, ADMIN | OWNER submits; ADMIN decides |
| Event | owner user | owner user |
| Enquiry | the consumer who sent it, and members of the target business | Consumer creates and withdraws. Members reply and decline. |
| Quotation | the consumer, and business members | Members create and send (OWNER or MANAGER). The consumer accepts or declines. |
| Booking | the consumer, and business members | Status transitions per the state machine; each actor gets specific transitions. |
| Conversation and messages | participants only | participants |
| Review | public once published | author creates once per completed booking; business replies once |

Implementation rules:
- **Ownership in the query.** Every query is scoped by ownership, for example `where: { id, businessId: { in: memberBusinessIds } }`. Never "fetch, then compare in the client".
- **Not found, not forbidden.** A resource the caller may not see returns **404**, not 403, to avoid leaking that it exists.
- **No client authority.** Role, `business_id` and `verification_status` sent by a client are ignored except where they are path parameters, and path parameters are authorised on the server.

## 6. Environment variables (additions)

| Variable | Where | Secret |
|---|---|---|
| `USER_SESSION_SECRET` | web server | yes (≥ 32 random bytes) |
| `EMAIL_PROVIDER_API_KEY`, `EMAIL_FROM` | web server | key: yes |
| `STORAGE_ENDPOINT`, `STORAGE_REGION`, `STORAGE_BUCKET_PUBLIC`, `STORAGE_BUCKET_PRIVATE`, `STORAGE_ACCESS_KEY_ID`, `STORAGE_SECRET_ACCESS_KEY`, `STORAGE_PUBLIC_BASE_URL` | web server | keys: yes |
| `EXPO_PUSH_ACCESS_TOKEN` | web server (optional, enhanced push security) | yes |
| `TRUSTED_IP_HEADER`, `CRON_SECRET` | web server (launch T6 / T10) | `CRON_SECRET`: yes |
| `MIN_SUPPORTED_CONSUMER_VERSION`, `MIN_SUPPORTED_PARTNER_VERSION` | web server | no |
| `EXPO_PUBLIC_API_BASE_URL` | each app (`.env`, EAS env) | **no, it is public** |

APNs and FCM credentials live in EAS (`eas credentials`), never in the repository.

## 7. Testing and quality gates

- **Contracts.** Unit tests for zod schemas in `packages/contracts` (`node --test`, like the existing tests).
- **Server.**
  - Service-level tests for each authorisation policy, including the negative cases "member of business A cannot read business B's leads" and "consumer cannot accept another consumer's quotation".
  - API tests against a disposable local Postgres. Never against production.
- **Apps.** `typecheck` and `lint` per app; component tests added with each feature; manual device passes on iOS and Android before each store build.
- **CI (later).** Web lint, tests and build, plus per-app typecheck and lint, plus `npx expo-doctor`.

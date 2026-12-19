# admin-web: LAST PROMISE staff administration

The independent admin application (ADR-002). It runs on its own origin (`admin.lastpromiseevents.com`, D13), renders on the server, and will talk to `apps/api` (ADR-004) server-to-server. **Owned by the Admin/API track** (`docs/architecture/OWNERSHIP_AND_CLEANUP_AUDIT.md` §5).

**Status: foundation shell (Release 1, admin foundation phase).** It has layout, navigation, states, the auth architecture and an API client. It has **no admin features, no real authentication and no RBAC yet**. Every section shows a truthful "not available yet" state. No data is simulated.

## Commands

From the repository root:

| Command                                                      | What it does                                      |
| ------------------------------------------------------------ | ------------------------------------------------- |
| `npm run admin-web:dev`                                      | Development server on http://localhost:3001       |
| `npm run admin-web:build` / `admin-web:start`                | Production build / server on port 3001            |
| `npx turbo run lint typecheck test build --filter=admin-web` | All checks for this app                           |
| `npm run verify`                                             | All checks for every workspace (website included) |

Inside `apps/admin-web`: `npm run dev | build | start | lint | typecheck | test | format | format:check`.

## Environment

Copy `.env.example` to `apps/admin-web/.env.local` (never committed). `src/lib/env.ts` validates it with zod at server start (`src/instrumentation.ts`). **An invalid configuration stops the server**, and error messages name the variable without showing its value.

| Variable                   | Required                               | Notes                                          |
| -------------------------- | -------------------------------------- | ---------------------------------------------- |
| `ADMIN_AUTH_MODE`          | no (default `api`)                     | `api` or `development-placeholder` (see below) |
| `ADMIN_API_BASE_URL`       | no, until the API exists               | https only (http allowed for localhost)        |
| `ADMIN_DEV_SESSION_SECRET` | only in `development-placeholder` mode | ≥ 32 characters; signs the development cookie  |

## Authentication: real vs development placeholder

|             | `api` (default; the only mode a deployment can use)                                                                                                                                                                 | `development-placeholder` (local only)                                                                                                                             |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| What it is  | Real staff authentication delegated to `apps/api` (ADR-006): credentials (+ TOTP), opaque API session token in a `__Host-` cookie (HttpOnly, Secure, SameSite=Strict), session verified by the API on every request | **Not authentication.** A button signs in a fixed "Development User" so screens can be built before the API exists                                                 |
| Today       | The form validates input and reports **"not available yet"**. No session can be created. Every protected route redirects to sign-in. **It fails closed.**                                                           | Signed (HMAC-SHA256), expiring, HttpOnly cookie, so it cannot be forged by editing the cookie. All navigation is visible.                                          |
| Guard rails | —                                                                                                                                                                                                                   | **Refused when `NODE_ENV=production`.** `next start` refuses to serve, every route answers 500 (verified). Red banner on every screen. No password field is shown. |

**Protected-route architecture** (Next.js authentication guide):

1. `src/proxy.ts`: an **optimistic** redirect to `/login?next=…` when the session cookie is absent. It also sets a per-request **nonce CSP**.
2. `src/lib/auth/session.ts`: the **data access layer**, and the authoritative check. `requireSession()` is called by the `(admin)` layout **and** by every page. Server Actions and route handlers must call it as well.
3. `src/lib/auth/providers/*`: one `AuthProvider` per mode. Adding real auth means implementing `providers/api.ts` and `signInWithCredentials` (in `src/app/actions/auth.ts`) against the API. The pages do not change.

`next` redirect targets are validated (`src/lib/auth/redirect.ts`), so sign-in cannot be used as an open redirect.

## Navigation and permissions

`src/config/navigation.ts` is the single source for the sidebar, breadcrumbs and section routes. It has 16 groups, as specified, and each item names its permission key (ADR-007 format `<module>.<resource?>.<action>`, PRD actions).

- **Deny by default:** `filterNavigation(groups, session.permissions)` shows only granted items, and empty groups disappear. It runs on the server; the client receives only the filtered list.
- **When the RBAC API ships:** the `api` provider returns the user's effective permission keys, and they must match the registry in `apps/api/src/rbac/permissions.ts`. Nothing else changes.
- Hiding a link is UX only. **The API enforces every action** (ADR-002 §4). Section pages also show an access-denied state when the permission is missing.
- `phase` records the Release 1 phase that delivers each section.

**Adding a real section:** create a route file such as `src/app/(admin)/events/page.tsx`. It takes precedence over the `[...section]` catch-all. Call `requireSession()` first, then fetch with `getAdminApiClient()`.

## Structure

```text
src/
  proxy.ts                  nonce CSP + optimistic auth redirect
  instrumentation.ts        validates the environment at startup
  app/
    layout.tsx, globals.css root document, design tokens (mirror @lp/brand)
    (auth)/login/           sign-in (real form, or the clearly marked dev placeholder)
    (admin)/layout.tsx      protected shell (requireSession + permission-filtered navigation)
    (admin)/page.tsx        dashboard (empty states; no simulated figures)
    (admin)/[...section]/   one route for every navigation item until its phase lands
    (admin)/ui-kit/         component catalogue: development only, 404 in production
    (admin)/loading.tsx, error.tsx   loading skeleton; error boundary that keeps the shell
    not-found.tsx, global-error.tsx  404 page; last-resort boundary (root)
    api/health/             liveness: {"status":"ok"}
    actions/auth.ts         Server Actions: sign in, development session, sign out
  components/
    layout/                 AdminShell (sidebar/drawer), Breadcrumbs, UserMenu, NotificationsMenu
    ui/                     Button, Card, PageHeader, Badge, Alert, Empty/Error/AccessDenied/Loading states
  config/navigation.ts      navigation + permission filtering (pure, unit-tested)
  lib/
    env.ts, server-env.ts   environment schema and cached access
    auth/                   session DAL, providers, cookie names, signed dev token, redirect guard
    api/admin-api.ts        server-only client on @lp/api-client (TRD error envelope)
tests/                      node:test unit tests (Node type stripping)
```

## Conventions

- **No Tailwind.** The website's Tailwind v4 build scans the whole repository, so Tailwind classes here would end up in the customer site's CSS. Use CSS Modules and the tokens in `globals.css`. A test keeps the brand values equal to `@lp/brand`.
- **No inline `style` props in server-rendered markup:** the production CSP allows only nonce'd styles.
- **Server-only code** (`server-env`, `auth/session`, `api/admin-api`) imports `server-only`. Pure modules (`env`, `navigation`, `auth/session-token`, `auth/redirect`) have no Next.js imports, so they are unit-tested directly.
- **Tests run with Node type stripping:** no TypeScript parameter properties or enums (an ESLint rule enforces this). Tested modules import each other with relative `.ts` paths.
- **Formatting:** Prettier 3.10.3, scoped to this app (`npm run format:check`). Repository-wide adoption is a separate decision.
- **Security headers** (`next.config.ts` + `proxy.ts`): nonce CSP (`strict-dynamic`, no `unsafe-inline` scripts or styles in production), `X-Robots-Tag: noindex`, `robots.txt` disallow-all, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, a restrictive `Permissions-Policy` (camera is added in Phase 6 for the check-in scanner), and COOP/CORP same-origin.

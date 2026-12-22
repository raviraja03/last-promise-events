# admin-web: LAST PROMISE staff administration

The independent admin application (ADR-002). It runs on its own origin (`admin.lastpromiseevents.com`, D13), renders on the server, and will talk to `apps/api` (ADR-004) server-to-server. **Owned by the Admin/API track** (`docs/architecture/OWNERSHIP_AND_CLEANUP_AUDIT.md` §5).

**Status: staff authentication and access management (Release 1, founder Phase 4, D22).**

- **Built:** real staff sign-in through `apps/api` (password, TOTP MFA, recovery codes, refresh rotation), password reset, invitation acceptance, and the Staff and Access screens (users, roles and grants, overrides, scopes, sessions, audit log, own account security).
- **Not built:** every other section still shows a truthful "not available yet" state. No data is simulated.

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
| `ADMIN_API_BASE_URL`       | yes in `api` mode                      | https only (http allowed for localhost)        |
| `ADMIN_DEV_SESSION_SECRET` | only in `development-placeholder` mode | ≥ 32 characters; signs the development cookie  |

## Authentication: real vs development placeholder

|             | `api` (default; the only mode a deployment can use)                                                                                                                                                                 | `development-placeholder` (local only)                                                                                                                             |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| What it is  | Real staff authentication delegated to `apps/api` (ADR-006): credentials (+ TOTP), opaque API session token in a `__Host-` cookie (HttpOnly, Secure, SameSite=Strict), session verified by the API on every request | **Not authentication.** A button signs in a fixed "Development User" so screens can be built before the API exists                                                 |
| Today       | Sign-in → MFA verification or mandatory enrolment → session. A revoked, expired or unknown token is "no session". **It fails closed.**                                                                              | Signed (HMAC-SHA256), expiring, HttpOnly cookie, so it cannot be forged by editing the cookie. All navigation is visible.                                          |
| Guard rails | —                                                                                                                                                                                                                   | **Refused when `NODE_ENV=production`.** `next start` refuses to serve, every route answers 500 (verified). Red banner on every screen. No password field is shown. |

**Protected-route architecture** (Next.js authentication guide):

1. `src/proxy.ts`: an **optimistic** redirect to `/login?next=…` when no session cookie is present. It also **rotates the refresh token** when the 15-minute access cookie has expired (a refused refresh clears the cookies), and sets a per-request **nonce CSP**.
2. `src/lib/auth/session.ts`: the **data access layer**, and the authoritative check. `requireSession()` is called by the `(admin)` layout **and** by every page. Server Actions and route handlers must call it as well.
3. `src/lib/auth/providers/*`: one `AuthProvider` per mode. `providers/api.ts` sends the access token to `GET /api/v1/admin/auth/session` and receives the staff member and their effective permissions.

**Cookies (`api` mode):**

- `__Host-lp_admin_session` holds the access token. It expires 30 s before the token does.
- `__Host-lp_admin_refresh` holds the refresh token, until the 12 h absolute expiry.
- `__Host-lp_admin_mfa` holds the MFA challenge, for 5 or 15 min.
- All three are HttpOnly, Secure and SameSite=Strict. Tokens never reach browser JavaScript, and the browser never calls the API.

**Client IP:** admin-web forwards `X-Real-IP` (or the last `X-Forwarded-For` hop) to the API for throttling and audit. nginx must set `X-Real-IP $remote_addr`.

**Access screens:**

- `/access/users` and `/access/users/[id]`: list, invite, profile, status, roles, overrides, scopes, sessions, MFA reset and the permission preview.
- `/access/roles` and `/access/roles/[id]`: roles and the grant editor.
- `/access/audit`: the audit log.
- `/account/security`: your own sessions and password.

Actions appear only with the matching permission. Every action is a Server Action in `src/app/actions/access.ts` that calls the API, and **the API re-checks every permission, scope and rule.** A 403 shows the access-denied state; a resource outside your scope is a 404.

`next` redirect targets are validated (`src/lib/auth/redirect.ts`), so sign-in cannot be used as an open redirect.

## Event catalogue and CMS (Phase 5, D23)

- `/events` and `/events/[id]`: event list with filters, create, and one editor page. The editor covers details, venue and dates (entered in the event's own time zone), capacity, cover image, tags, SEO, ticket types (prices in rupees, sent in paise), schedule, gallery (library images or YouTube and Vimeo links), the publishing checklist and workflow buttons, duplication, and status and audit history.
- `/catalogue/venues` and `/catalogue/taxonomy`: cities and venues; categories, subcategories and tags.
- `/media`: the media library, uploads and alt text. Uploads go through a Server Action to the API, which checks the real type from the bytes. `serverActions.bodySizeLimit` is 6 MB for that.
- `/cms/pages`, `/cms/banners`, `/cms/faqs`, `/cms/testimonials`, each with a detail page that has the publishing workflow and audit history.

How the screens behave:

- Forms send the `version` they were rendered with, so a stale save is refused with a "reload" message instead of overwriting someone else's change.
- Buttons appear only with the matching permission. Live content is editable only with the publish permission too.
- Images are shown through `/media/<id>/file`, a session-checked route that fetches them from the API, so the CSP keeps `img-src 'self'`.

API reference: `docs/architecture/CATALOGUE_CMS_API.md`.

## Enquiries, CRM and event operations (Phase 6, D24)

- `/enquiries` and `/enquiries/[id]`: the enquiry dashboard, filters and list, recording phone or walk-in enquiries, and one page per enquiry for triage, assignment, status, conversion to a lead (with matching customer profiles offered first), follow-ups, notes, files and activity.
- `/crm/leads` and `/crm/leads/[id]`: the pipeline board (move a lead from its card) and the lead page with requirements, proposals, assignment, interactions, follow-ups, notes, files, stage history and activity.
- `/crm/proposals` and `/crm/proposals/[id]`: the proposal list, and the quote editor (line items in rupees with a tax percentage per line; the API computes the totals), sending, decisions, revisions and withdrawal.
- `/crm/follow-ups`: the follow-up calendar, two weeks at a time in India time, with overdue items first.
- `/customers` and `/customers/[id]`: customer profiles, duplicate warnings and merging, leads, interaction history, notes and activity.
- `/operations`, `/operations/[id]`, `/operations/tasks` and `/operations/incidents`: the operations dashboard, starting a project from a won lead, and the project page with team, tasks, run sheet, budget against spend, expenses, incidents, notes, files and activity.

Files download through `/crm/attachments/<id>/file`, which forwards the staff session to the API. The API checks access to the record each time, and the file is always sent as a download. Budgets and expenses are records only; nothing here takes a payment.

API reference: `docs/architecture/CRM_OPERATIONS_API.md`.

## Bookings and payments (Phase 7, D25, test mode)

- `/bookings` and `/bookings/[id]`: bookings in the caller's city or event scope with filters; booking on a buyer's behalf (choose an event, then tickets; one key per form, so a double submit books once); expiring overdue holds; and one page per booking with tickets, totals, seat holds, status history, payments (only with `payments.read`) and cancellation (`bookings.manage`).
- `/payments`, `/payments/[id]` and `/payments/reconciliation`: gateway orders with their attempts and events, reconciliation issues with their resolution, running reconciliation (`payments.reconcile`), and the gateway event log.
- **Development only:** a booking awaiting payment shows a fake-gateway card that plays the buyer's payment (success, failure, or a lost webhook). It goes through the API's development route, which the API refuses in production.

Nothing in the admin panel can mark a booking paid: only the gateway's signed webhook, or reconciliation against the gateway, does. Totals are base prices; fees and GST are not decided (D11), so the screens say so.

API reference: `docs/architecture/BOOKINGS_PAYMENTS_API.md`.

## Tickets and check-in (Phase 8, D26)

- `/tickets` and `/tickets/[id]`: issued tickets in the caller's event scope, with filters. Each ticket page shows the check-in history, plus cancel and reissue (`tickets.cancel`) and undo admission (`checkin.undo`). The QR display at `/tickets/[id]/qr` needs `tickets.qr.view`, and opening it is an audited view. The SVG is checked against the API's exact shape and shown through `<img>`.
- `/check-in`: today's gates in scope. `/check-in/[eventId]` is the **gate scanner** for staff phones: the rear camera with `jsqr` decoding in the browser, plus typed ticket numbers, with every verdict from the API. It works **online only**, with a paper fallback.
- `/check-in/reports` and `/check-in/[eventId]/attendance`: event check-in reports and the attendance dashboard (totals, by ticket type, by hour, refusals, by staff), with the check-in log and undo.
- The booking detail lists its issued tickets for holders of `tickets.read`.

The camera needs HTTPS (or `localhost`) and is allowed for this origin only (`Permissions-Policy: camera=(self)`).

API reference: `docs/architecture/TICKETING_CHECKIN_API.md`.

## Notifications and support (Phase 9, D27)

- `/notifications`: the delivery log (masked addresses, status, attempts, errors) with 24-hour monitoring, and retrying failed messages (`notifications.manage`). `/notifications/[id]` shows one message's values and attempts, with retry and cancel.
- `/notifications/templates` and `/notifications/templates/[key]/[channel]`: every workflow and channel, on, off or locked with the reason; the editor previews with example values and saves (`notifications.templates.manage`). Locked workflows (SMS, push, reminders, refunds, customer sign-in) cannot be switched on.
- `/support`: the support inbox (open, mine, unassigned, escalated, all) with counts and filters. `/support/new` records a phone, e-mail or walk-in request. `/support/[id]` has the conversation, replies (e-mailed to the customer), internal notes, assignment, status, priority, escalation to a supervisor, resolve, close, reopen, the history and the e-mails sent.

The API checks every permission and the ticket's scope; the pages hide what the caller cannot do.

API reference: `docs/architecture/NOTIFICATIONS_SUPPORT_API.md`.

## Dashboard and reports (Phase 10, D28)

- `/`: the dashboard. With `reports.read`, it shows KPI cards (bookings, conversion, cancellations, and gross captured with `payments.read`), daily booking and payment charts, the open sales pipeline and an operations summary for the chosen days and event. Without `reports.read`, it lists the sections the staff member can open.
- `/reports/events`, `/reports/bookings`, `/reports/finance`, `/reports/crm`, `/reports/operations`: one page per area. They share date-range and event filters held in the URL (IST days, at most 366), so a report can be bookmarked.
- `/reports/exports`: the CSV exports the caller may download. `/reports/download/[report]` is a route handler that proxies the file from apps/api with the caller's token, never cached.
- Charts are SVG drawn on the server (`src/components/reports/Charts.tsx`): no chart library, no client JavaScript, no inline styles (CSP). Each has a tooltip on every mark and a table view.

The API checks every permission and scope; the pages hide what the caller cannot open.

API reference: `docs/architecture/REPORTING_API.md`.

## Navigation and permissions

`src/config/navigation.ts` is the single source for the sidebar, breadcrumbs and section routes. It has 16 groups, as specified, and each item names its permission key (ADR-007 format `<module>.<resource?>.<action>`, PRD actions).

- **Deny by default:** `filterNavigation(groups, session.permissions, { all: session.isSuperAdmin })` shows only granted items, and empty groups disappear. It runs on the server; the client receives only the filtered list.
- **Keys** must match the registry in `apps/api/src/modules/rbac/permission-registry.ts`. Sections whose module has not shipped have unregistered keys, so only a Super Admin (every permission, by flag) sees them.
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
    (auth)/login/mfa[/setup]/, forgot-password/, reset-password/, invite/accept/   sign-in steps
    (admin)/access/…, (admin)/account/security/   staff and access management, own account
    actions/auth.ts         Server Actions: sign in, MFA, password, invitation, development session, sign out
    actions/access.ts       Server Actions: staff, role, override, scope, session and department changes
    (admin)/events/[id]/    event list and editor: details, SEO, cover, tags, tickets, schedule, gallery, workflow, history
    (admin)/catalogue/…     cities and venues; categories and tags
    (admin)/media/          media library and upload
    (admin)/cms/[collection]/[id]/   pages, banners, FAQs and testimonials with publish workflow
    media/[id]/file/        session-checked image route (keeps the CSP at img-src 'self')
    actions/catalogue.ts, events.ts, cms.ts   Server Actions for Phase 5 (thin calls; the API enforces every rule)
    (admin)/enquiries/, (admin)/crm/…, (admin)/customers/, (admin)/operations/…   Phase 6 screens
    crm/attachments/[id]/file/   session-checked private file download
    actions/enquiries.ts, crm.ts, operations.ts, records.ts   Server Actions for Phase 6
    (admin)/bookings/…, (admin)/payments/…   Phase 7 screens
    actions/bookings.ts     Server Actions for Phase 7 (bookings, cancellation, reconciliation, dev payment)
    (admin)/tickets/…, (admin)/check-in/…   Phase 8 screens (tickets, QR display, scanner, attendance)
    actions/tickets.ts      Server Actions for Phase 8 (cancel, reissue, undo, scan)
  components/
    layout/                 AdminShell (sidebar/drawer), Breadcrumbs, UserMenu, NotificationsMenu
    ui/                     Button, Card, PageHeader, Badge, Alert, Empty/Error/AccessDenied/Loading states
    crm/                    RecordsPanel (notes, follow-ups, files) and ActivityPanel, shared by the Phase 6 pages
    check-in/Scanner.tsx    the gate scanner (client component: camera, jsqr, typed numbers)
  config/navigation.ts      navigation + permission filtering (pure, unit-tested)
  lib/
    env.ts, server-env.ts   environment schema and cached access
    auth/                   session DAL, providers, cookie names, signed dev token, redirect guard
    api/admin-api.ts        server-only client on @lp/api-client (TRD error envelope)
    api/mutate.ts           shared Server Action plumbing: FormReader (form text → API JSON), mutate()
    api/crm-types.ts, crm-form.ts   Phase 6 response shapes and labels; form helpers
    api/booking-types.ts    Phase 7 response shapes and status tones
    api/ticket-types.ts     Phase 8 response shapes, tones and the QR image check
    catalogue-format.ts     event-time-zone conversion and rupee/paise helpers (pure, unit-tested)
    cms-collections.ts      CMS collection form definitions
tests/                      node:test unit tests (Node type stripping)
```

## Conventions

- **No Tailwind.** The website's Tailwind v4 build scans the whole repository, so Tailwind classes here would end up in the customer site's CSS. Use CSS Modules and the tokens in `globals.css`. A test keeps the brand values equal to `@lp/brand`.
- **No inline `style` props in server-rendered markup:** the production CSP allows only nonce'd styles.
- **Server-only code** (`server-env`, `auth/session`, `api/admin-api`) imports `server-only`. Pure modules (`env`, `navigation`, `auth/session-token`, `auth/redirect`) have no Next.js imports, so they are unit-tested directly.
- **Tests run with Node type stripping:** no TypeScript parameter properties or enums (an ESLint rule enforces this). Tested modules import each other with relative `.ts` paths.
- **Formatting:** Prettier 3.10.3, scoped to this app (`npm run format:check`). Repository-wide adoption is a separate decision.
- **Security headers** (`next.config.ts` + `proxy.ts`): nonce CSP (`strict-dynamic`, no `unsafe-inline` scripts or styles in production), `X-Robots-Tag: noindex`, `robots.txt` disallow-all, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, a restrictive `Permissions-Policy` (only `camera=(self)`, for the gate scanner, since Phase 8), and COOP/CORP same-origin.

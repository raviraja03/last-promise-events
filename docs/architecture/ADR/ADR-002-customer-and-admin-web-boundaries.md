# ADR-002 — Customer and admin web boundaries

**Status:** **Accepted** in principle (founder, 2026-12-18, D4: `apps/admin-web`). Hostnames remain open under **D13**. · **Date:** 2026-12-18

> **D13 (2026-12-18):** `admin.lastpromiseevents.com` is approved. No DNS record or TLS certificate is assumed to exist; both are verified before use.

## Context

- **Admin lives in the customer site today.** The admin UI is part of the customer Next.js app: `src/app/admin/*` and `src/app/api/admin/*`, with `src/lib/admin-auth.ts` for auth. It shares the customer origin, cookie jar, CSP and deployment.
- **One shared admin identity.** Admin auth is a **single shared identity** (`ADMIN_EMAIL` + `ADMIN_PASSWORD_HASH` from env) with a 12 h cookie session. There are no staff accounts, roles or MFA.
- **What the documents require:**
  - PRD §3 and TRD §3 and §12: the admin is a **separate protected Next.js application with its own deployment boundary**, MFA for privileged users, permission-aware navigation, masked sensitive fields, reason capture for high-risk actions, export audit and session timeout. It is never indexed.
  - TRD §3: all clients use the same API, and authorisation is server-side.

## Decision (proposed)

1. **Admin web.** Create `apps/admin-web` (Next.js, same major as customer-web), served from its **own origin**. Proposed: `admin.lastpromiseevents.com` (D13).
   - **Rendering.** It is server-rendered and calls `apps/api` server-to-server with the staff session. Browser calls go through the admin-web origin (BFF route handlers), so the API is never exposed to admin browser CORS.
   - **Robots and indexing.** `X-Robots-Tag: noindex, nofollow` is sent on every response, plus `robots.txt` set to `Disallow: /`.
   - **Headers.** A stricter CSP than the customer site.
   - **Cookie.** The staff session cookie is host-only (no `Domain` attribute), `__Host-` prefixed, `Secure`, `HttpOnly`, `SameSite=Strict`.
   - **Timeouts.** Idle timeout 30 min, absolute 12 h (ADR-006).
2. **Customer web.** `apps/customer-web` keeps the public site and gains the authenticated customer area (account, bookings, tickets, refunds, support). It calls `apps/api` and contains **no admin routes** once the migration is done.
3. **Migration.** The current `/admin` enquiry, vendor-verification and review-moderation pages are re-implemented in admin-web against the new API in Phase 2–3. The old `/admin` stays until its replacement passes UAT. After that, it is removed and `/admin` on the customer origin redirects to the admin origin.
4. **UI gating.** Navigation and controls hide what the staff user lacks permission for. This is **UX only**: every action is enforced in the API (ADR-007).

## Alternatives considered

| Option | Why not chosen |
|---|---|
| Keep `/admin` inside customer-web with RBAC | It violates the PRD/TRD separate-deployment requirement. Admin and customer would also share CSP, cookies and the blast radius. |
| Admin as a Next.js "zone" on the same domain | It still shares the origin and cookie scope, which is a weaker boundary. |

## Consequences

- **Deployables.** One more app to deploy, monitor and secure (ADR-010). It needs a DNS record and TLS certificate.
- **Shared UI.** No shared React web component package is assumed for R1. If duplication appears, a `packages/ui-web` can be introduced later. Tokens come from `@lp/brand`.

## Open questions / founder input

- **D13:** the admin hostname, and whether to restrict admin access by IP allow-list or VPN in addition to MFA (recommended for Super Admin).

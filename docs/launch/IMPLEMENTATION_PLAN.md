# LAST PROMISE — Implementation Plan

**Prepared:** 2026-12-14. Based on `docs/launch/PROJECT_AUDIT.md`.
**Deadline status:** the original 2026-12-13 date has **passed**. This plan re-bases the four working days to **Mon 14 – Thu 17 Dec 2026**, with two release gates.

## Guiding decisions

1. **One backend.** Extend the existing Next.js route handlers, Prisma 7 and PostgreSQL. Do not add Supabase or a separate API service.
2. **Reuse the existing auth design** (scrypt, opaque token, HMAC-hashed DB session, server-side checks) and generalise it from "one env admin" to a `User` table with roles. It is already reviewed and working, and a library would also force migrating admin auth mid-launch.
3. **Mobile-ready by construction.** New customer endpoints live under `/api/v1/...` and accept the session either from the HttpOnly cookie (web) or an `Authorization: Bearer` header (future mobile). They return JSON only.
4. **Static content stays static for launch.** Services and portfolio remain in `src/data/*.ts`. A DB-backed CMS with uploads is phase 2. This is a deliberate scope cut, not an omission.
5. **No invented content.** About, Privacy and Terms use only business-supplied text. Placeholders must be visibly marked and must block go-live.
6. **Next.js 16 conventions.** Use `proxy.ts` (the renamed `middleware`) only for optimistic redirects. Authorisation stays in every page and route handler. Read `node_modules/next/dist/docs/` before writing code (per `AGENTS.md`).

## Release gates

| Gate | Target | Scope |
|---|---|---|
| **R1: Public launch** | End of Day 2 (Tue 15 Dec) | Full public site, legal pages, enquiry plus email confirmation and admin alert, hardened admin, production infrastructure |
| **R2: Customer portal and events** | End of Day 4 (Thu 17 Dec), go/no-go | Accounts, verification, recovery, My Enquiries, enquiry→event conversion, My Events, admin customers and events |
| Phase 2 (after launch) | Week of 21 Dec onwards | DB-backed service and portfolio management with uploads, multi-staff admin with MFA, CSV export, analytics |

R2 is **at risk**. It depends on blocker B4 (email provider) by Day 2 at the latest. If R2 misses its gate, R1 stays live and the customer portal ships later. R1 must not be held back for R2.

---

## Prioritised tasks

Effort is in focused engineer-hours. "Deps" are task or blocker IDs from the audit (§9).

### P0: required for R1

| ID | Task | Affected files | Deps | Effort | Acceptance criteria |
|---|---|---|---|---|---|
| **T1** | **Restore the full public homepage and fix public navigation.** Bring `main`'s composition back into `src/app/page.tsx` (Navbar, Hero, Experience, Services, PortfolioGallery, ContactCTA, Footer). Keep `launching-soon.module.css` unused but in place. Fix `Services.tsx` so "Explore All Services" renders once, outside the map. Point Hero, Experience and Portfolio CTAs at `/contact`. | `src/app/page.tsx`, `src/components/Services.tsx`, `src/components/Experience.tsx`, `src/components/portfolio/PortfolioGallery.tsx` | B7 (confirm) | 2 h | `/` renders all sections. Every Navbar and Footer link resolves to an existing page or anchor. A single "Explore All Services" button. `npm run lint` shows no web errors. The logo and design are unchanged. |
| **T2** | **Fix lint gate.** Add `apps/mobile/**` to root `globalIgnores` (mobile has its own lint). Use `<Link>` if the holding page is retained. | `eslint.config.mjs` | – | 0.5 h | `npm run lint` exits 0. |
| **T3** | **Legal pages:** `/privacy` and `/terms` with business-approved text. Add Footer links. Link the Privacy Policy from the enquiry consent checkbox. | `src/app/privacy/page.tsx`, `src/app/terms/page.tsx`, `src/components/Footer.tsx`, `src/components/enquiries/EnquiryForm.tsx`, `src/app/sitemap.ts` | **B5** | 2 h plus legal turnaround | Pages render with approved text and a "last updated" date. Linked from the footer and the consent text. Present in the sitemap. |
| **T4** | **Root error, 404 and loading states.** | `src/app/not-found.tsx`, `src/app/error.tsx`, `src/app/global-error.tsx`, `src/app/admin/loading.tsx` | – | 1.5 h | An unknown URL shows a branded 404. A thrown error shows a branded recovery page. No stack traces in production. |
| **T5** | **Security headers and config.** In `next.config.ts`: `poweredByHeader: false`, and `headers()` with HSTS, `X-Content-Type-Options`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `frame-ancestors 'none'`, and a CSP compatible with next/font, next/image and motion (start with Report-Only for one deploy if time allows). | `next.config.ts` | – | 2 h | `curl -I` shows the headers on `/`, `/contact` and `/admin`. No console CSP violations in a browser smoke test. |
| **T6** | **Trustworthy client IP for rate limits.** Use only the hosting platform's trusted header (for example `x-vercel-forwarded-for` on Vercel, or the right-most proxy-appended hop behind a known proxy). Make it configurable with `TRUSTED_IP_HEADER`. | `src/lib/enquiries/security.ts`, `.env.example` | **B1** | 1 h | A unit test shows that a spoofed `x-forwarded-for` does not change the bucket key under the production configuration. |
| **T7** | **Site URL from env.** `metadataBase`, robots and sitemap use `NEXT_PUBLIC_SITE_URL`. Document that the apex↔www redirect must happen at the host, so the origin check sees one origin. | `src/app/layout.tsx`, `src/app/robots.ts`, `src/app/sitemap.ts` | B3 | 0.5 h | Sitemap URLs match the env. Production POST from the canonical host succeeds and from a non-canonical host redirects first. |
| **T8** | **Email provider and notifications.** Implement `EnquiryNotifier` with the chosen provider: customer acknowledgement (reference, summary, no internal fields) and admin alert. Send after commit. Failure is logged and does not fail the submission. Update the success screen copy only when sending succeeded. Add a shared `src/lib/email/` module for reuse by T12. | `src/lib/enquiries/notifications.ts`, `src/lib/email/*` (new), `src/app/api/enquiries/route.ts`, `EnquiryForm.tsx`, `.env.example` | **B4** | 4 h | A staging submission delivers both emails, and SPF/DKIM pass. A provider outage still returns 201 and logs `enquiry_notification_failed`. No PII in logs. |
| **T9** | **Admin fixes.** Remove the "Supabase" copy from `AdminLoginForm.tsx:36`. Show the full admin email in the activity log (`AdminEnquiryDetail.tsx:129`). Add `Cache-Control: no-store` to the remaining admin 4xx responses. | admin components and routes | – | 0.5 h | Copy is accurate and the activity shows the actor. |
| **T10** | **Production infrastructure.** Provision the DB, set env secrets on the host, run `npm run db:migrate` as a controlled release step against the confirmed target, configure the domain and TLS, and set up backups. Add a session and rate-limit cleanup job (cron route protected by `CRON_SECRET`, or a scheduled SQL job). | host config, `src/app/api/cron/cleanup/route.ts` (new), `.env.example`, `docs/PHASE_04_SETUP.md` | **B1, B2, B3, B6** | 4 h | `https://<domain>` serves the build. Migration status is up to date. A backup and restore has been tested once. Cleanup deletes expired rows. |
| **T11** | **R1 verification.** Browser end-to-end on staging: submit an enquiry → emails → admin login → update status → activity → logout. Run Lighthouse and axe on `/`, `/services/weddings`, `/contact` and `/admin/enquiries`. Fix any AA contrast failures by adjusting opacity tokens only, not the design. | – | T1–T10 | 3 h | All steps pass. Lighthouse a11y ≥ 95, SEO ≥ 95, performance ≥ 80 on mobile. Results recorded in `PRODUCTION_CHECKLIST.md`. |

**R1 total: about 21 h (2 engineer-days), excluding external turnaround on B1–B6.**

### P1: required for R2

| ID | Task | Affected files | Deps | Effort | Acceptance criteria |
|---|---|---|---|---|---|
| **T12** | **Identity data model.** Migration adding `users` (id, email unique citext/lowercased, password_hash, name, phone, role `CUSTOMER`/`ADMIN`, email_verified_at, created/updated), `user_sessions` (generalise `admin_sessions`: token_hash, user_id, expires, revoked, user_agent, plus a `kind` cookie/bearer field), and `auth_tokens` (purpose `VERIFY_EMAIL`/`RESET_PASSWORD`, token_hash, expires, used_at). Add a nullable `customer_id` FK on `event_enquiries`. Additive only, with no destructive changes. Keep the env admin login working through the transition (seed the env admin as an `ADMIN` user). | `prisma/schema.prisma`, `prisma/migrations/2026121x_customer_identity/` | T10 | 4 h | The migration applies cleanly to a copy of production. Existing admin login still works. Rollback SQL is documented. |
| **T13** | **Auth library refactor.** Move `src/lib/admin-auth.ts` to `src/lib/auth/` with `getSession(request?)` (cookie or Bearer), `requireRole('ADMIN'|'CUSTOMER')`, `hashPassword` and `verifyPassword` (reuse scrypt), and single-use token helpers. Admin routes switch to `requireRole('ADMIN')`. | `src/lib/auth/*`, all `src/app/api/admin/**`, `src/app/admin/**` | T12 | 4 h | Existing admin tests and smoke checks pass. A customer session gets 403 on `/api/admin/*`. |
| **T14** | **Customer auth endpoints and pages:** register, login, logout, verify email, request reset, reset password. Rate-limit each per IP and per email. Use uniform responses so accounts cannot be enumerated. Passwords must be at least 12 characters. Sessions are rotated on login and all are revoked on reset. | `src/app/api/v1/auth/*`, `src/app/(account)/register`, `login`, `forgot-password`, `reset-password`, `verify-email` | T8, T13 | 8 h | Full flows work on staging with real email. Expired or reused tokens are rejected. Brute force is throttled. Responses do not reveal whether an email exists. |
| **T15** | **Customer portal:** dashboard, My Enquiries (list and detail with a customer-safe status label and timeline, **never** internal notes or priority), and Profile (name, phone, change password). Enquiries are linked when the user is logged in at submission, or claimed after email verification by matching the verified email. | `src/app/(account)/account/*`, `src/app/api/v1/me/*`, `src/app/api/enquiries/route.ts` | T14 | 6 h | A customer sees only their own records (test with two accounts, including IDOR attempts by guessing UUIDs). Internal fields are absent from responses. |
| **T16** | **Event model and conversion.** `events` table (id, enquiry_id unique FK, customer_id, title, category, event_date, city, venue, guest_count, status `PLANNING`/`CONFIRMED`/`COMPLETED`/`CANCELLED`, created_by). Admin action "Convert to event" is allowed when the enquiry status is `CONFIRMED`. It runs as a transaction and is idempotent (one event per enquiry). The conversion is logged in activity. | `prisma/schema.prisma` + migration, `src/app/api/admin/enquiries/[id]/convert/route.ts`, `AdminEnquiryDetail.tsx` | T12, T13 | 5 h | Converting twice returns the same event. Only admins can convert. The event appears for the customer. |
| **T17** | **Admin events and customers.** Events list, detail and status update. Customers list and detail (profile, enquiries, events), read-only apart from deactivation. | `src/app/admin/events/*`, `src/app/admin/customers/*`, `src/app/api/admin/events/*`, `src/app/api/admin/customers/*`, `AdminNavigation.tsx` | T16 | 6 h | Paging, search and auth match the enquiry module patterns. |
| **T18** | **My Events (customer).** | `src/app/(account)/account/events/*`, `src/app/api/v1/me/events/*` | T16 | 2 h | A customer sees only their events. |
| **T19** | **Tests.** Node test-runner unit tests for auth helpers and authorisation rules. An integration script against a disposable local DB for register→verify→login→enquiry→convert→view. | `tests/*` | T12–T18 | 4 h | `npm test` is green and covers role checks and IDOR. |

**R2 total: about 39 h (≈ 2.5 engineer-days for one engineer).** This is why R2 needs **two engineers on Days 3–4**, or it slips.

### P2: after launch

| ID | Task | Effort |
|---|---|---|
| T20 | DB-backed Service management (admin CRUD; public pages read from DB with ISR, seeded from `src/data/services.ts`) | 1 d |
| T21 | Portfolio management with uploads (signed upload to object storage, MIME and size allow-list, image re-encode, EXIF strip) | 1.5 d, needs B9 |
| T22 | Multi-staff admin with per-user accounts, TOTP MFA and an admin audit log viewer | 1.5 d |
| T23 | Dedicated `/about`, `/portfolio` and `/digital-solutions` pages using approved copy | 0.5 d plus content |
| T24 | Image optimisation: optimise logo, move CSS backgrounds to `next/image`, de-duplicate imagery | 0.5 d |
| T25 | Cleanup: remove `*.backup.*` files and unused SVGs, update README, untrack `next-env.d.ts` | 1 h (needs explicit approval to delete) |
| T26 | Data retention job and customer data export/delete request flow (DPDP) | 1 d |

---

## Four-day schedule (re-based)

| Day | Date | Engineer A | Engineer B / Business | Exit criterion |
|---|---|---|---|---|
| **1** | Mon 14 Dec | T1, T2, T4, T5, T7, T9 | Business resolves B1, B3, B4, B6 and B7 today. Legal drafts B5. DevOps starts B2. | Lint, build and tests green. Full site on staging. |
| **2** | Tue 15 Dec | T6, T8, T10, T3 (when text arrives), T11 | Start T12 schema review | **R1 go/no-go at 17:00.** Public site live with confirmations. |
| **3** | Wed 16 Dec | T12, T13, T14 | T16, then T17 | Accounts work on staging. Conversion works. |
| **4** | Thu 17 Dec | T15, T18 | T19, R2 staging run of the full workflow, checklist sign-off | **R2 go/no-go at 16:00.** Ship or defer to the following week. |

**Hard dependencies:** without B4 (email) by Day 2 noon, T8 and T14 cannot be verified, so R2 is automatically deferred. Without B5 (legal text), R1 cannot go public. In that case, keep the holding page live and run the full site on a password-protected staging URL.

---

## Recommended first task

**T1: Restore the full public homepage and fix public navigation**, with T2 alongside it.

- It has no external dependencies and can start immediately.
- It reuses existing, working components from `main` (no redesign or rebuild).
- It fixes the most visible defects: the broken `/#about`, `/#portfolio` and `/#experience` links and the duplicated "Explore All Services" button.
- It unblocks T11 (end-to-end and accessibility verification) and gives the business a complete staging site to review while credentials and legal text are gathered.

While T1 is under way, the business owner should resolve B1, B3, B4, B6 and B7 the same day.

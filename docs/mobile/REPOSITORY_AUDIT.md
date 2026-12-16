# Repository Audit — Consumer & Partner Mobile Platform

**Audit date:** 2026-12-16
**Branch audited:** `launching-soon` at `9ee131e` (plus uncommitted `scripts/run-next.mjs`, `.env.example`)
**Scope:** whole repository, with the questions "what can the Consumer app and the Partner (vendor) app reuse, and what is missing?"

Related, earlier audits (still valid and not repeated here):
- `docs/launch/PROJECT_AUDIT.md` — website production audit (blockers B1–B9).
- `docs/MOBILE_ARCHITECTURE.md` — Day 1 mobile foundation (2026-11-24).

Status words below are used strictly:
- **Working:** verified in this audit.
- **Partial:** exists but incomplete.
- **Missing:** does not exist.
- **Broken:** exists and fails.

---

## 1. Summary

| Area | Status | One-line finding |
|---|---|---|
| Production website `https://lastpromiseevents.com` | **Broken** | Every path (`/`, `/contact`, `/services`, `/api/enquiries`, `/admin`) returns **502 Bad Gateway** from `nginx/1.24.0 (Ubuntu)`. nginx is up, but the Next.js process behind it is not answering. |
| Next.js website (local) | Working | Next 16.4.6 builds. tsc, lint and tests pass (see launch audit). |
| Backend APIs | Partial | There are 4 route handlers: public enquiry create, plus admin session, enquiry list and enquiry update. There is no user, consumer or vendor API. |
| Database | Partial | Prisma 7 + PostgreSQL. There is one migration with 4 tables: `event_enquiries`, `enquiry_activity`, `admin_sessions`, `rate_limit_buckets`. There are no users, businesses, services, quotations or bookings. |
| Authentication | Partial | Only a single administrator: credentials come from environment variables (scrypt hash), with an opaque cookie session. There are no consumer or vendor accounts and no bearer tokens for mobile. |
| Supabase | Missing (not used) | `supabase/migrations/` is an empty directory. No Supabase client, keys or dependency exist. The only mention is wrong UI copy in `src/components/admin/AdminLoginForm.tsx:36`. |
| Consumer mobile app (`apps/mobile`) | Partial | Expo SDK 58 / RN 0.88 shell. Verified running on an iOS simulator today; typecheck and lint pass. All screens except Welcome are placeholders. |
| Vendor mobile app | Missing | No partner app, bundle ID or routes exist. |
| Shared packages (UI, theme, API client, types, schemas) | Missing | Mobile tokens are hand-copied from the web CSS. Zod schemas exist only inside the web app. |
| Brand assets | Working | The final logo `public/images/last-promise-logo.png` (2172×724) is byte-identical to `apps/mobile/assets/images/last-promise-logo.png`. |
| Deployment config | Partial | nginx on Ubuntu (from response headers). There is no process-manager config, Dockerfile, CI or EAS config in the repo. |
| Mobile store / build accounts | Missing | No `eas.json` and no Expo project ID. Apple/Google ownership of `com.lastpromise.app` is unconfirmed. |

**Bottom line:**
- The platform today is a marketing website with one enquiry form and a single-admin inbox, plus a mobile shell.
- Everything the two apps need (identity, businesses, catalogue, enquiries-to-vendors, quotations, bookings, messaging, notifications, reviews) has to be built on the existing Next.js backend.
- **Nothing in the repository implements any of it yet.**

---

## 2. Git configuration

- **Single Git root.** Remote `origin` → `github.com/raviraja03/last-promise-events`.
- **Branches.**
  - Local: `main`, `launching-soon` (current), `feat/mobile-foundation`.
  - Remote: `main`, `launching-soon`, `development`.
  - `origin/development` is stale (it stops at `b6cbf97`, "readme file added").
- **Where the mobile app lives.** It is already merged into `launching-soon`, through `104dce8` and the earlier history. `apps/mobile` is 59 files that are not on `main`.
- **Uncommitted work.** The port-from-env change (`scripts/run-next.mjs`, `.env.example`) is uncommitted.
- **Env files are ignored.** The root `.gitignore` covers `.env*` (with `!.env.example`), and `apps/mobile/.gitignore` covers `.env`, `.env.*` and `.env*.local`. `apps/partner/.env` would be ignored by the root rule too.
- **Generated file.** `next-env.d.ts` is listed in `.gitignore` but still tracked, so it shows as modified after every build.

## 3. Next.js website

| Item | Finding |
|---|---|
| Location | Repository root (`src/`, `package.json`, `next.config.ts`). It must not be moved without approval. |
| Stack | Next 16.4.6 (Turbopack, `proxy.ts` convention), React 19.3.0, Tailwind v4, zod 4.6, Prisma 7.10 with `@prisma/adapter-pg`. Node ≥ 22.6. |
| Pages | `/`, `/services`, `/services/[slug]`, `/contact`, `/admin`, `/admin/login`, `/admin/enquiries`, `/admin/enquiries/[id]`, branded 404 and error pages. |
| Content | Services and portfolio are static TypeScript data (`src/data/services.ts`, `src/data/portfolio.ts`), not database rows. |
| Security | CSP and security headers were added in `9ee131e`. Admin mutations check the request origin against `NEXT_PUBLIC_SITE_URL`. |
| Scripts | `dev`/`start` go through `scripts/run-next.mjs` (PORT from env). Other scripts: `build` = `prisma generate && next build`, `db:migrate` = `prisma migrate deploy`. |
| Leftovers | `Hero.backup.tsx`, `Navbar.backup.tsx`, `globals.backup.css`, `launching-soon.module.css` and the default Next SVGs in `public/` are unused. Kept per the no-delete rule. |

## 4. Backend APIs

| Route | Method | Auth | Status | Mobile-reusable? |
|---|---|---|---|---|
| `/api/enquiries` | POST | Public, idempotency key, honeypot, timing check, rate limit | Working (locally, with a database) | The pattern is reusable: validation, idempotency and rate limit. The payload is website-specific (an enquiry to Last Promise itself, not to a vendor). |
| `/api/admin/session` | POST / DELETE | Same-origin and cookie | Working (needs a correctly escaped hash, see launch audit) | No. It is cookie-based and limited to one admin. |
| `/api/admin/enquiries` | GET | Admin cookie | Working | No (admin only). |
| `/api/admin/enquiries/[id]` | GET / PATCH | Admin cookie and same-origin | Working | No (admin only). |

Response conventions today:
- Errors are `{ error: string }`; validation errors add `fields`.
- Success shapes vary by route: `{ reference }`, `{ ok: true }`, `{ items, count, page, pageSize, pages }`.
- There is no versioning, no `code` field and no request ID.

The mobile `apiRequest` already reads `message | error | code`, so it can consume a better envelope. API_CONTRACTS.md proposes one for `/api/v1`.

Notifications: `src/lib/enquiries/notifications.ts` exists, but delivery is disabled. There is no email, SMS or push provider (launch blocker B4).

## 5. Database schema and migrations

- **Engine and access.** PostgreSQL through Prisma 7.10.
  - `prisma7.config.ts` loads `dotenv/config`, which reads `.env` only.
  - It uses `DIRECT_URL ?? DATABASE_URL`.
- **Migration.** There is one migration, `prisma/migrations/20261117090000_event_enquiries`.
- **Tables.** IDs are UUIDs (`gen_random_uuid()`), columns are snake_case, statuses are `VARCHAR` validated by zod (not Prisma enums), and timestamps are `timestamptz`.

| Table | Purpose |
|---|---|
| `event_enquiries` | Website enquiries to Last Promise. Customer contact details, event details, status pipeline NEW → … → CONFIRMED / LOST / ARCHIVED, priority, internal notes. |
| `enquiry_activity` | Status change log per enquiry (`changed_by` is an email string). |
| `admin_sessions` | HMAC-hashed opaque admin session tokens. |
| `rate_limit_buckets` | Fixed-window rate limiting. |

Preserve all four tables and the migration. The design in DATABASE_DESIGN.md is **additive only**.

## 6. Authentication

What exists:
- **One administrator.** The administrator is defined by the `ADMIN_EMAIL` and `ADMIN_PASSWORD_HASH` environment variables. The hash format is `scrypt$salt$hash`. In a `.env` file each `$` must be escaped as `\$`, because Next expands variables.
- **Admin sessions.** A random token is stored as an HMAC-SHA256 hash in `admin_sessions` and sent in an `HttpOnly` cookie.
- **Origin checks** on mutating admin routes.
- **Rate-limited login.** The rate-limit IP hash trusts the first `x-forwarded-for` entry, so it can be spoofed (launch task T6).

What is missing:
- **Accounts and tokens:**
  - User table and registration.
  - Email verification, password reset and account deletion. Account deletion is mandatory for App Store apps that support account creation.
  - Bearer or device tokens for native apps.
- **Roles and permissions:**
  - Roles and business membership.
  - Any resource-level authorisation outside the admin check.

The mobile side has:
- `expo-secure-store` storage for one opaque session string.
- A Zustand store with `restoring | authenticated | unauthenticated | unavailable` states.
- `Stack.Protected` route guards.

There is **no login implementation and no mock auth**, which is correct. Keep it that way.

## 7. Existing Expo / React Native project (`apps/mobile`)

| Item | Finding |
|---|---|
| Runtime | Expo SDK 58.0.26, React Native 0.88.1, React 19.3.0, TypeScript 6.0. Expo Router 58 with typed routes; React Compiler on. |
| State / data | TanStack Query 5 (provider only, no queries yet), Zustand 5 (session only). |
| Not installed | React Hook Form, `@hookform/resolvers`, zod. All three are required by the target stack. |
| Routes | `(public)`: welcome, login, register, forgot-password, verify-email. `(app)/(tabs)`: home, explore, events, saved, profile, via `NativeTabs`. Plus `index` and `session-loading`. |
| Implemented UI | Branded Welcome screen. Shared `AppScreen`, `EmptyState`, `ErrorState`, `LoadingState`, `RoutePlaceholderScreen`. |
| API client | `shared/api/apiClient.ts` uses fetch with JSON, normalised `ApiError` / `NetworkError` and an HTTPS-only base URL (localhost allowed). It sends no auth header yet. |
| Config | `EXPO_PUBLIC_API_BASE_URL` only. `apps/mobile/.env` does not exist, so every API call throws a configuration error. |
| Identity | Name "Last Promise", slug `last-promise`, scheme `lastpromise`, bundle and package `com.lastpromise.app`. Ownership is unconfirmed. |
| Features | `features/{discovery,enquiries,events,guests,invitations,rsvp,profile}` are empty `.gitkeep` folders. "guests / invitations / rsvp" come from an earlier host-focused idea and are not in the new consumer scope. Keep the folders but don't plan around them. |
| Quality | `npm run typecheck` and `npm run lint` both pass. The app ran on the iPhone 18 Pro simulator through Expo Go today. |
| Dependencies | Expo reports SDK patch updates (58.0.26 → 58.1.3). These are not applied, per the no-upgrade rule. A moderate `minimatch` advisory via `@expo/fingerprint` remains (see `docs/MOBILE_ARCHITECTURE.md`). |
| Packaging | It has its own `package-lock.json`. The root is not an npm workspace. |

## 8. Design system and brand

| Token | Web (`src/app/globals.css`) | Mobile (`shared/theme/tokens.ts`) |
|---|---|---|
| Ivory / text | `#f8f5ef` | `#F8F5EF` |
| Champagne / gold / accent | `#d6ad60` | `#D6AD60` |
| Charcoal | `#080808` | — |
| Taupe | `#89705a` | — |
| Background (mobile) / admin text | `#252322` (admin) | `#252322` |
| Muted | — | `#C5BFB5` |
| Fonts | Outfit (headings), Manrope (body), via `next/font` | System fonts. Outfit and Manrope are not bundled. |

**Logo files:**
- `public/images/last-promise-logo.png` is the final logo. Its mobile copy is identical.
- `public/images/Black Background Logo.png` is a variant.
- `apps/mobile/assets/images/icon.png` (1024²) and `android-icon-foreground.png` are mobile icons. Their final approval is unconfirmed.

**Gaps:**
- The tokens are duplicated by hand.
- There is no typography scale, radius or elevation scale, and no button or input primitives.
- Fonts don't match between web and mobile.

## 9. Environment variables

| Variable | Where | Secret? | Notes |
|---|---|---|---|
| `DATABASE_URL`, `DIRECT_URL` | web server | yes | Production values unknown (blocker B2). |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD_HASH`, `ADMIN_SESSION_SECRET` | web server | yes | Escape `$` as `\$` in `.env` files. |
| `IDEMPOTENCY_SECRET`, `RATE_LIMIT_HASH_SECRET` | web server | yes | |
| `NEXT_PUBLIC_SITE_URL` | web (baked in at build time) | no | |
| `PORT` | web server | no | New. Read by `scripts/run-next.mjs`. |
| `EXPO_PUBLIC_API_BASE_URL` | mobile (embedded in the bundle) | **no, it is public** | Never put secrets in `EXPO_PUBLIC_*`. |

Future variables, documented in ARCHITECTURE.md:
- `USER_SESSION_SECRET`
- Email provider key
- Storage bucket and keys
- `EXPO_ACCESS_TOKEN` (CI only)
- Push credentials (held in EAS, not the repo)

No secret values were read or copied for this audit.

## 10. Deployment configuration

- **Live web host.** Ubuntu with nginx 1.24 as the reverse proxy. The upstream Next.js process is down (502). The likely cause is one of:
  - The process isn't running.
  - It is on a port nginx does not proxy to.
  - It crashed at startup (missing `.env` or database).

  This ties to the PORT and `.env` work in this branch.
- **No repo-managed deploy.** There is no systemd unit, PM2 ecosystem file, Dockerfile or CI pipeline in the repo. `deploy/` is empty.
- **No mobile build or release config.** There is no `eas.json`, no `extra.eas.projectId`, and no EAS Update or release channel config.

## 11. Implemented / incomplete / missing / broken

**Broken**
1. The production website returns 502.
2. Local admin login fails when the `$` signs in the hash are not escaped in `.env` (documented; not a code defect).

**Implemented (verified)**
- Website pages, enquiry API, admin inbox, security headers, branded error pages.
- Mobile shell: routing, guards, SecureStore session adapter, API transport, brand tokens, Welcome screen.

**Incomplete**
- Mobile login, register, forgot-password and verify-email are placeholders.
- All tab screens are placeholders.
- The email notifier is disabled.
- Rate-limit IP handling can be spoofed.

**Missing (needed for the brief)**
- **Platform foundations:**
  - Shared packages.
  - The vendor app.
  - User identity and device sessions.
  - Roles, memberships and authorisation helpers.
  - `/api/v1`.
- **Business data:**
  - Businesses and verification.
  - Categories, services and portfolio.
  - Events, vendor enquiries, quotations and bookings.
- **Engagement:**
  - Messaging and notifications.
  - Push tokens.
  - Reviews.
  - Media storage.
- **Release:**
  - EAS and store setup.
  - Analytics and crash reporting.
  - Privacy policy and terms for vendors.

## 12. Blockers and missing credentials

| ID | Blocker | Owner | Blocks |
|---|---|---|---|
| **MB1** | **Production website is down (502).** Diagnosis and owner commands are in `docs/launch/INCIDENT_2026-12-16_502.md`. Fix the upstream process: `.env`, `PORT`, process manager, database. | Ops | Everything; the apps call this server. |
| MB2 | Production and staging PostgreSQL credentials, plus a **staging** database for migrations (launch B2). | Ops | All schema work beyond local. |
| MB3 | Transactional email provider and verified sender domain (launch B4). | Business / Ops | Registration verification, password reset, invitations. |
| MB4 | Object storage: S3-compatible bucket, public and private, plus keys (launch B9). | Ops | Portfolio, avatars, verification documents. |
| MB5 | Apple Developer, Google Play Console and Expo (EAS) organisation accounts. Confirm `com.lastpromise.app` and `com.lastpromise.partner`. | Business | Builds, TestFlight / internal testing, push. |
| MB6 | Push credentials: APNs key (Apple) and FCM v1 service account (Google), uploaded to EAS. | Business / Ops | Notifications. |
| MB7 | Product decisions (listed in IMPLEMENTATION_PLAN.md §2): marketplace model, vendor category taxonomy, verification documents, payments, cancellation policy, review moderation. | Business | Database design freeze. |
| MB8 | Legal: consumer and vendor terms, privacy policy (DPDP Act 2023 compliance), account deletion policy. | Business / Legal | Store submission. |
| MB9 | Approval to add `packages/` and `apps/partner`, and to apply the additive Prisma migrations. **M1 (packages) approved and done 2026-12-16.** `apps/partner` and all migrations are still unapproved. | Repository owner | M2 onward. |

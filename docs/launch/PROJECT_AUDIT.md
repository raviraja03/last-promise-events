# LAST PROMISE — Production Launch Audit

**Audit dates:** 2026-12-10 (inspection and validation) and 2026-12-14 (re-checked; source unchanged)
**Branch audited:** `launching-soon` @ `104dce8` (local). `origin/launching-soon` is one commit ahead (`ba2cb57`, "port read from .env file", adds `scripts/run-next.mjs`). That commit is not merged locally and was not audited as running code.
**Original deadline:** 2026-12-13. **That date has passed.** See `IMPLEMENTATION_PLAN.md` for a re-based plan.
**Method:** I read every source file in `src/`, `prisma/`, `scripts/`, `tests/` and `docs/`, plus the root config. I ran type-check, lint, unit tests, a production build, `npm audit`, a read-only `prisma migrate status`, and HTTP smoke tests against `next start`. I did not change any source code.

---

## 1. Executive summary

The repository holds a well-built **marketing website and an enquiry lead-capture system**. It does not yet hold the business application described in the launch brief.

- **Real and verified:** public enquiry submission persisted to PostgreSQL through Prisma, with validation, idempotency, honeypot, timing check, a DB-backed rate limit and an origin check. There is a single-administrator portal with login, dashboard, enquiry list (search, filter, sort, pagination), enquiry detail, status, priority, notes and a status audit trail. Five service detail pages are static and statically generated.
- **Present but unreachable on this branch:** the full homepage (Hero, About/Philosophy, Services, Portfolio concept gallery, Contact CTA). On `launching-soon`, `/` is a "Launching soon" holding page. Those components are orphaned, and several navbar links point to anchors that no longer exist.
- **Entirely missing:** customer accounts (registration, login, password recovery, email verification, dashboard, My Enquiries, My Events, profile), any email delivery, the Event entity and enquiry-to-event conversion, admin customer, event, service and portfolio management, file storage, Privacy Policy and Terms pages, security headers, deployment configuration, and CI.
- **Not used:** Supabase. The `supabase/` folder is empty and the backend is direct PostgreSQL through Prisma 7. One UI string still mentions Supabase.

**Readiness:** about **35%** of the requested scope exists. The public website plus enquiry intake plus admin enquiry management is close to launchable, at roughly 1–1.5 days of work, once the credential and legal blockers below are resolved. The customer portal and event workflow are greenfield work. They cannot be delivered safely in the original window, which has passed anyway.

---

## 2. Repository audit

| Area | Finding | Evidence |
|---|---|---|
| Git root | `/Users/peeyushjain/Development/lastpromiseevents`, single repo, no nested Git roots. Remote is `github.com/raviraja03/last-promise-events`. Branches: `main`, `launching-soon` (current), `feat/mobile-foundation`, `origin/development`. | `git remote -v`, `git branch -a` |
| Branch divergence | `main` has the full homepage. `launching-soon` replaces `src/app/page.tsx` with a holding page, adds `apps/mobile` (Expo) and mobile docs, and excludes `apps/mobile` in `tsconfig.json`. Local branch is 1 commit behind origin. | `git diff --stat main..launching-soon` |
| Stack | Next.js **16.4.6** (Turbopack), React **19.3.0**, TypeScript 5.9, Tailwind **v4** (CSS-first, no `tailwind.config`), Prisma **7.10.1** with `@prisma/adapter-pg` and `pg`, zod 4, motion 14, lucide-react. Node ≥ 22.6 (machine: 24.22.3, npm 11.19.1). | `package.json` |
| Next config | Only `turbopack.root`. No `headers()`, no `poweredByHeader: false`, no `images` config. | `next.config.ts` |
| TS config | `strict: true`, `@/*` path to `src/*`, `apps/mobile` excluded. | `tsconfig.json` |
| Tailwind | v4 through `@tailwindcss/postcss`. Theme tokens in `@theme inline` in `src/app/globals.css` (ivory, champagne, charcoal, taupe, gold; fonts Outfit and Manrope). | `postcss.config.mjs`, `src/app/globals.css` |
| Prisma config | `prisma7.config.ts` (non-default name, but the CLI auto-loaded it during the build). Datasource uses `DIRECT_URL` with fallback to `DATABASE_URL`. | build log: "Loaded Prisma config from prisma7.config.ts" |
| Env vars | `.env.example` documents `DATABASE_URL`, `DIRECT_URL`, `ADMIN_EMAIL`, `ADMIN_PASSWORD_HASH`, `ADMIN_SESSION_SECRET`, `IDEMPOTENCY_SECRET`, `RATE_LIMIT_HASH_SECRET`, `NEXT_PUBLIC_SITE_URL`. Local `.env` has all eight set and is gitignored. It points at a **local** PostgreSQL (`127.0.0.1`, db `lastpromiseevents_local`) and a localhost site URL. **Values were not read or copied.** | `.env.example`, `.gitignore` |
| Docs | `docs/PHASE_04_SETUP.md` (accurate setup), `docs/LAUNCH_PLAN.md` and `docs/MOBILE_ARCHITECTURE.md` (mobile, targets 2027-01-01). `README.md` is unmodified create-next-app boilerplate. | `docs/`, `README.md` |
| Build/deploy config | **None.** No `vercel.json`, Dockerfile, CI pipeline (`.github/`, `.gitlab-ci.yml`), health check or deployment docs beyond `PHASE_04_SETUP.md`. The hosting target is unknown. | file listing |
| Database | PostgreSQL with one migration `20261117090000_event_enquiries`. Tables: `event_enquiries`, `enquiry_activity`, `admin_sessions`, `rate_limit_buckets`. CHECK constraints mirror the zod enums. `updated_at` trigger. Local DB reports "Database schema is up to date". | `prisma/schema.prisma`, `prisma/migrations/…/migration.sql` |
| Auth | Hand-rolled single-admin auth: scrypt password hash in env, opaque 32-byte token in an HttpOnly cookie, and HMAC-SHA256 of the token stored in `admin_sessions` with a 12 h expiry and revocation. No customer auth. | `src/lib/admin-auth.ts` |
| Supabase | Not integrated. The `supabase/migrations/` folder is empty and there is no dependency. | `ls supabase` |
| Generated/tracked noise | `next-env.d.ts` is tracked despite being in `.gitignore`. `tsconfig.tsbuildinfo` is untracked. Backup duplicates: `Hero.backup.tsx` (identical to `Hero.tsx`), `Navbar.backup.tsx`, `globals.backup.css`. Boilerplate SVGs are in `public/` (`next.svg`, `vercel.svg`, …). | `git ls-files`, `diff` |

---

## 3. Validation results (run 2026-12-10)

| Check | Command | Result |
|---|---|---|
| TypeScript | `npx tsc --noEmit` | ✅ **Pass** (exit 0) |
| ESLint | `npm run lint` | ❌ **Fail** (exit 1): 2 errors, 1 warning. (a) `src/app/page.tsx:34` uses `<a href="/">` instead of `<Link>` (`@next/next/no-html-link-for-pages`). (b) `apps/mobile/src/features/auth/screens/WelcomeScreen.tsx:11` has a `require()` import and an `<Image>` missing alt. The root ESLint config lints `apps/mobile`, which it should ignore. |
| Unit tests | `npm test` | ✅ **8/8 pass**. They cover only the enquiry zod schema and HMAC helpers (`tests/enquiry-schema.test.ts`). There are no API, integration, E2E or accessibility tests. |
| Production build | `npm run build` | ✅ **Pass.** 19 static pages. `/`, `/services`, robots and sitemap are static. Five `/services/[slug]` pages are SSG. Admin and API routes are dynamic. |
| Dependency audit | `npm audit` | ⚠️ **5 vulnerabilities (1 critical, 3 high, 1 low), all in build/dev tooling**, not the runtime bundle. `cross-spawn` (critical, **Windows-only** command injection, via eslint and `@prisma/dev`). `effect` ReDoS via `@prisma/config` (high ×3 chain through `prisma`). `minimatch` (low, via eslint). npm's suggested fix downgrades Prisma to 6.12 (a breaking change), so **it was not applied**. |
| Outdated | `npm outdated` | Patch/minor updates available: next 16.5.1, react 19.3.1, lucide, postcss. **None applied.** |
| Migrations | `prisma migrate status` (read-only) | Local DB up to date with the 1 migration. **There is no production database.** |
| HTTP smoke test | `next start` + `curl` | See §4. |

> Side effect disclosed: the smoke test's failed admin-login attempt went through the real rate limiter and wrote one row to `rate_limit_buckets` in the **local** development database. No enquiries were created. The build and type-check also regenerated `next-env.d.ts` and `tsconfig.tsbuildinfo` and the gitignored `src/generated/prisma`.

---

## 4. Route inventory (verified by HTTP)

| Route | HTTP | Notes |
|---|---|---|
| `/` | 200 | "Launching soon" holding page (`src/app/page.tsx`). Single CTA is `mailto:`. Does not render Navbar or Footer. |
| `/services` | 200 | Overview of 5 services from static data. |
| `/services/{weddings,corporate-events,private-events,destination-events,digital-experiences}` | 200 | SSG with per-page metadata and OpenGraph. |
| `/services/nope` | 404 | Branded `services/[slug]/not-found.tsx`. |
| `/contact`, `/contact?service=weddings` | 200 | 4-step enquiry form with service preselection. |
| `/admin`, `/admin/enquiries` | 307 → `/admin/login` | Server-side session check works. |
| `/admin/login` | 200 | |
| `/robots.txt`, `/sitemap.xml` | 200 | Sitemap lists `/`, `/services`, `/contact` and 5 services. Domain is hard-coded. |
| `/portfolio`, `/about`, `/experiences`, `/digital-solutions`, `/privacy`, `/terms`, `/login`, `/register`, `/dashboard` | **404** | Do not exist. |
| `GET /api/admin/enquiries` (no cookie) | 401 | ✅ |
| `PATCH /api/admin/enquiries/:id` (no cookie) | 401 | ✅ |
| `POST /api/enquiries` with invalid body | 422 with field errors | ✅ |
| `POST /api/enquiries` with foreign `Origin` | 403 | ✅ |
| `POST /api/enquiries` with `text/plain` | 415 | ✅ |
| `POST /api/admin/session` with wrong credentials | 401 | ✅ |
| Response headers on `/` | — | Only `X-Powered-By: Next.js`. **No** CSP, HSTS, X-Frame-Options, X-Content-Type-Options, Referrer-Policy or Permissions-Policy. |

**Not verified end-to-end:** a successful browser enquiry submission, and successful admin login, update and logout. These need a real browser and a write to the database. The code paths are correct on reading, but they must be demonstrated on staging before launch (see checklist).

---

## 5. Functionality matrix

Legend: **WORKING** = implemented and verified by build, test or HTTP. **PARTIAL** = some real implementation, but incomplete or unverified end-to-end. **BROKEN** = exists but misbehaves. **MISSING** = not implemented.

### 5.1 Public website

| Module | Status | Evidence / gap |
|---|---|---|
| Homepage | **BROKEN** (on this branch) | `src/app/page.tsx` is a holding page. The full homepage exists on `main` (`git show main:src/app/page.tsx`), composed from `Hero`, `Experience`, `Services`, `PortfolioGallery`, `ContactCTA`. None of these is imported anywhere on `launching-soon`. Restoring them is a copy, not a rebuild. |
| Experiences (overview) | **WORKING** | `/services` with `src/components/services/ServicesOverview.tsx`, titled "Our Experiences". No `/experiences` alias. |
| Service details | **WORKING** | `src/app/services/[slug]/page.tsx`, `ServiceHero`, `ServiceDetails`, `ServiceCTA` and data in `src/data/services.ts`. The CTA deep-links to `/contact?service=…`. |
| Digital Solutions | **PARTIAL** | Exists only as the service `/services/digital-experiences`. There is no dedicated page. Decide whether that slug is enough. |
| Portfolio | **PARTIAL** (orphaned) | `src/components/portfolio/*` and `src/data/portfolio.ts` work on `main` as a homepage section (`#portfolio`). They are explicitly labelled "Concept gallery — imagery … does not represent completed Last Promise Events projects" ✅ honest. There is no `/portfolio` route and it is unreachable on this branch. |
| About | **PARTIAL** (orphaned) | Only the `#about` section inside `src/components/Experience.tsx` (philosophy copy). There is no `/about` page and no team or company facts. **Do not invent them.** |
| Contact | **WORKING** (UI and validation verified; DB write verified only by code reading and local migration state) | `src/app/contact/page.tsx`, `src/components/enquiries/EnquiryForm.tsx`, `src/app/api/enquiries/route.ts`. |
| Privacy Policy | **MISSING** | The form collects name, email, phone and event details with a consent checkbox. There is no policy to link to, which is a legal blocker (India DPDP Act 2023 notice requirements). |
| Terms | **MISSING** | |
| Global 404 / error / loading | **MISSING** | Only `services/[slug]/not-found.tsx`. No root `not-found.tsx`, `error.tsx`, `global-error.tsx` or `loading.tsx`. |
| SEO | **PARTIAL** | Per-page titles and descriptions, canonical URLs, robots (disallows `/admin`, `/api/admin`), sitemap, and OG on service pages. Gaps: no default OG/Twitter image, no `opengraph-image`, no JSON-LD (Organization/LocalBusiness), and `metadataBase`, robots and sitemap hard-code `https://lastpromiseevents.com` instead of using `NEXT_PUBLIC_SITE_URL`. Admin `/admin/login` is `noindex` ✅. |

### 5.2 Customer portal

| Module | Status | Evidence |
|---|---|---|
| Registration | **MISSING** | No `User`/`Customer` model, route or UI. |
| Login | **MISSING** | Only the admin login exists. |
| Password recovery | **MISSING** | No token model and no email provider. |
| Email verification | **MISSING** | Same as above. |
| Customer dashboard | **MISSING** | |
| My Enquiries | **MISSING** | Enquiries are not linked to any account. The customer receives a reference (`LPE-YYYY-XXXXXXXXXX`) but has no way to look it up. |
| My Events | **MISSING** | No Event model. |
| Profile | **MISSING** | |

### 5.3 Admin portal

| Module | Status | Evidence / gap |
|---|---|---|
| Admin login / logout | **PARTIAL** (WORKING for one admin) | `src/app/api/admin/session/route.ts`, `src/lib/admin-auth.ts`. Exactly **one** admin from env (`ADMIN_EMAIL`). No staff accounts, roles, MFA or password change. The login footer says "provisioned by an authorized Supabase project owner", which is wrong (`src/components/admin/AdminLoginForm.tsx:36`). |
| Dashboard | **WORKING** | `src/app/admin/page.tsx`: totals by status and category, 6 most recent. It runs 13 `count` queries per load (fine at current scale). |
| Enquiry management | **WORKING** | List: `src/components/admin/AdminEnquiryList.tsx` and `src/app/api/admin/enquiries/route.ts` (search, filters, sort, paging, mobile cards). Detail and update: `AdminEnquiryDetail.tsx` and `api/admin/enquiries/[id]/route.ts` (status, priority, internal notes, `SELECT … FOR UPDATE` transaction, activity log). Minor: activity shows `changed_by.slice(0,8)`, which truncates the admin email (`AdminEnquiryDetail.tsx:129`). No CSV export. |
| Customer management | **MISSING** | No customer entity. Customer data exists only as columns on each enquiry. |
| Event management | **MISSING** | |
| Service management | **MISSING** | Services are static TypeScript (`src/data/services.ts`), so edits need a deploy. This is acceptable for launch (see plan). |
| Portfolio management | **MISSING** | Static (`src/data/portfolio.ts`). No uploads or storage. |

### 5.4 Business workflow

| Step | Status | Evidence |
|---|---|---|
| Customer submits enquiry | **WORKING** | Client validation per step, then server zod `strictObject`. Honeypot `website` field. Minimum 2.5 s and maximum 2 h form age. |
| Database persists it | **WORKING** (code and schema; local DB migrated) | `prisma.eventEnquiry.create`. Unique `idempotency_key_hash`. DB CHECK constraints. Retry on reference collision. |
| Confirmation is generated | **PARTIAL** | An on-screen reference is shown. **No email.** `src/lib/enquiries/notifications.ts` always returns `"disabled"`, and the UI honestly says "We have not sent an email or WhatsApp confirmation". There is no admin alert either, so new leads are only noticed by checking the dashboard. |
| Admin reviews and updates | **WORKING** | See 5.3. |
| Customer tracks progress | **MISSING** | No customer identity and no lookup by reference. |
| Approved enquiry becomes an event | **MISSING** | No Event model. The status set ends at `CONFIRMED`, `LOST` or `ARCHIVED`. |

---

## 6. Frontend findings

### Broken navigation and non-functional controls
1. `src/components/Navbar.tsx:12-15` links to `/#about`, `/#portfolio` and `/#experience`. On this branch `/` has no such sections, so the links land at the top of the holding page. They work on `main`.
2. `src/components/Footer.tsx:26` links to `/#about`, with the same problem.
3. `src/components/Services.tsx:52-59` renders the "Explore All Services" button **inside** the `services.map`, so it repeats five times (once under each card). This is visible on `main`'s homepage.
4. `src/components/Experience.tsx:34` and `PortfolioGallery.tsx:134` use `href="#contact"`. These work only on the full homepage, where `ContactCTA` has `id="contact"`.
5. The holding page's only CTA is `mailto:hello@lastpromiseevents.com` (`src/app/page.tsx:65`). It does not use the working `/contact` form.
6. Unverified: whether the `hello@lastpromiseevents.com` mailbox exists and is monitored. It appears in 5 places.

### Loading and error states
- Admin client components have loading, error and empty states ✅. The enquiry form has busy and error states ✅.
- There is no route-level `loading.tsx`, `error.tsx` or global `not-found.tsx` (see 5.1).

### Responsive / layout
- Admin list switches to cards below `md` ✅. The navbar has a mobile menu with `aria-expanded` and `aria-controls` ✅.
- `/contact` uses `<Navbar solid />` (in flow) plus the form's own `pt-36 md:pt-40`, which likely leaves excess top whitespace. **Needs visual check.**

### Accessibility
- Good: skip link (`Navbar.tsx:25`), labelled form fields, `aria-invalid` and `aria-describedby`, focus moves to the step heading, `useReducedMotion`, a `prefers-reduced-motion` CSS guard, and a lightbox focus trap with Escape and arrow keys.
- Issues: `CrownMark` and the decorative artwork are fine (`aria-hidden`). On the holding page the logo link has an `aria-label` and the image alt duplicates it (minor). Colour contrast of `text-[#252322]/45`–`/50` small text on ivory is likely below 4.5:1 and **needs measurement**. Venue and contact-method radios are visually hidden (`sr-only`) inside labels. They are keyboard reachable, but the focus ring relies on `focus-within` (verify). There has been no automated axe or Lighthouse run (no browser tooling in repo).

### Branding consistency
- `src/app/globals.css:33-39` sets **unlayered** `h1,h2,h3 { font-weight: 800; text-transform: uppercase }`. In Tailwind v4, utilities live in `@layer utilities`, and unlayered rules win, so classes such as `font-light` on headings are ignored site-wide. This is how the site currently renders. Preserve it, but be aware that new headings will also be uppercase and bold.
- The admin header uses a text wordmark rather than the logo (acceptable for an internal tool).
- Footer copyright is hard-coded "© 2026".

### Duplicate / dead code
- `Hero.backup.tsx` (byte-identical to `Hero.tsx`), `Navbar.backup.tsx` and `globals.backup.css` are unused. `public/next.svg`, `vercel.svg`, `file.svg`, `globe.svg`, `window.svg` and `images/Black Background Logo.png` are unused. **Not deleted** (rule). Remove them in a later cleanup.
- Category label maps are duplicated in 4 files (`EnquiryForm.tsx`, `AdminEnquiryList.tsx`, `AdminEnquiryDetail.tsx`, `admin/page.tsx`). The budget label map is duplicated in 2.

### Performance
- The logo PNG is 473 KB and rendered `unoptimized` in `Navbar.tsx:28`, so it bypasses Next image optimisation on every page.
- `Hero`, `Experience` and `Services` use CSS `background-image` and lose `next/image` optimisation and lazy loading.
- Image reuse: `hero.jpg`, `experience.jpg`, `portfolio/celebration.jpg` and `portfolio/destination.jpg` are the **same file** (md5 identical). Every portfolio image duplicates a service image. **Image licence and provenance are undocumented.** These must be confirmed before public launch.
- The build is small and fast, and static pages are prerendered ✅.

---

## 7. Backend findings

| Area | Status | Notes |
|---|---|---|
| API routes | 4 route files, real | `api/enquiries` (POST), `api/admin/session` (POST, DELETE), `api/admin/enquiries` (GET), `api/admin/enquiries/[id]` (GET, PATCH). No server actions. |
| Validation | Strong | zod `strictObject` everywhere, bounded body readers (20 KB, 12 KB, 4 KB), JSON content-type enforcement, UUID id validation, allow-listed sort keys and search regex. |
| Error handling | Good | Generic user messages. Structured JSON logs containing error class name only, with no PII in enquiry logs. `Cache-Control: no-store` on most API responses (missing on a few 4xx paths). |
| DB access | Server-only | `import "server-only"` on Prisma, auth and rate-limit modules. The browser never touches the DB. Raw SQL uses tagged templates (parameterised) ✅. |
| DB policies | n/a | Direct Postgres with no RLS. Security relies on server code and on network restriction of DB credentials (as documented in `PHASE_04_SETUP.md`). |
| Housekeeping | Missing | `admin_sessions` and `rate_limit_buckets` are never pruned. There is no retention job for enquiries. |
| File storage | **MISSING** | No uploads anywhere. |
| Email | **MISSING** | Interface stub only (`src/lib/enquiries/notifications.ts`). No provider dependency or credentials. |
| Mobile reusability | Partial | The public enquiry API works for non-browser clients (no `Origin` header is allowed). Admin auth is cookie-only and same-origin. There is no versioned API and no bearer-token auth for future mobile customers. |

---

## 8. Security audit

| Topic | Rating | Finding |
|---|---|---|
| Admin authentication | Good for 1 user | scrypt hashes with timing-safe compare. Opaque random tokens, stored only as an HMAC. HttpOnly cookie, `Secure` in production, `SameSite=Lax`, 12 h expiry, server-side revocation on logout. Login rate limit is 8 per 15 min per IP. |
| | Gap | Single shared admin identity from env. No per-user accounts, MFA, password rotation UI, "log out all sessions" or account lockout. If staff share one credential, the audit trail is meaningless. |
| RBAC | **MISSING** | Only "is admin" exists. No roles (admin, staff, customer). Required before customer accounts exist. |
| Server-side enforcement | Good | Every admin page and API calls `getAdminSession()` / `requireAdminPage()` on the server. Verified with 401 and 307. No reliance on proxy/middleware. |
| CSRF | Adequate | `requestHasSameOrigin` on every mutating route, plus SameSite=Lax. A missing `Origin` is allowed by design (non-browser clients). **Launch risk:** the check compares against `NEXT_PUBLIC_SITE_URL`. If production is served from both `www.` and apex, or the variable is wrong, **every browser POST returns 403**. |
| Rate limiting | **Weakness** | The IP is taken from the first `x-forwarded-for` entry when `x-vercel-forwarded-for` is absent (`src/lib/enquiries/security.ts:38`). On any host other than Vercel that does not overwrite XFF, a client can spoof the header to bypass the enquiry limit (5/h) **and the admin brute-force limit**. Fix this per the hosting platform. |
| Secrets | OK | `.env` is gitignored and untracked. No secrets in the repo (checked `git ls-files`). Production secrets are not yet provisioned. |
| Input sanitisation | Good | zod validation, React escaping, no `dangerouslySetInnerHTML`, parameterised SQL. `mailto:` and `tel:` hrefs are built from validated email and E.164 phone. |
| Security headers | **MISSING** | No CSP, HSTS, frame-ancestors, nosniff, Referrer-Policy or Permissions-Policy. `X-Powered-By` is exposed. |
| File upload | n/a | No uploads exist. This is required before portfolio management. |
| Personal data | **Gap** | PII is stored in plaintext columns (normal), and IPs are stored only as HMAC hashes ✅. **Missing:** privacy notice, retention period, deletion/export procedure, backup encryption confirmation, and DB region. |
| Dependencies | Moderate | Tooling-only advisories (§3). No runtime advisories reported. |

---

## 9. Blockers and missing credentials

| # | Blocker | Owner | Blocks |
|---|---|---|---|
| B1 | **Hosting target** not chosen or configured (Vercel, VM or other). Decides the XFF handling, cron and env management. | Business / DevOps | Everything that goes live |
| B2 | **Production PostgreSQL** (managed, backups, TLS) with pooled `DATABASE_URL` and direct `DIRECT_URL` | DevOps | Go-live |
| B3 | **Domain and DNS** for `lastpromiseevents.com` (apex vs `www` decision), TLS, and the final `NEXT_PUBLIC_SITE_URL` | Business | Go-live, origin check |
| B4 | **Transactional email provider** (for example Resend, Postmark or SES), API key, verified sending domain (SPF/DKIM/DMARC) and an admin alert address | Business / DevOps | Confirmations, verification, password reset, so effectively the whole customer portal |
| B5 | **Privacy Policy and Terms text** approved by the business or legal counsel. Engineering must not invent legal terms. | Business / Legal | Public launch with a PII form |
| B6 | **Production admin credentials**: admin email(s), password hash generated privately, 3 × 32+ char secrets | Business | Admin portal |
| B7 | **Launch scope decision:** replace the holding page with the full site? Customer portal at launch or phase 2? | Product owner | Plan sequencing |
| B8 | **Image rights** for all `public/images/*`, and confirmation that `hello@lastpromiseevents.com` is a live mailbox | Business | Public launch |
| B9 | Object storage (S3/R2/Supabase Storage) credentials, needed only if portfolio uploads are in scope | DevOps | Portfolio management |

---

## 10. What not to do (and why)

- Do not introduce Supabase Auth or a second backend. The existing Prisma/Postgres plus route-handler backend is sound and already secured. Extend it.
- Do not rebuild the homepage, services, portfolio or enquiry form. Restore and reuse them.
- Do not populate the portfolio, About or testimonials with invented projects, clients or awards. Keep the existing "concept gallery" disclaimer.

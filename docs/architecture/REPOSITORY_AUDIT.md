# Repository and Environment Audit — Release 1, Phase 0

**Date:** 2026-12-18 · **Auditor:** Claude Code (Opus 5.5), acting under the R1 Milestones master prompt · **Status:** accepted by the founder: PASS WITH ACCEPTED RISKS (2026-12-18). §2.1 and §10 were updated for D1 and D14.

**Method:**
- Read every hand-written source file, the schema, the migrations, the configs and the in-repo docs on the newest branch.
- Exported branches with `git archive` into a scratch directory outside the repository and ran the quality gates there.
- **No application code was modified. No migrations were run. Nothing was pushed or deployed. No external endpoints were called.** The `.env` was inspected for **key names only**.

**Product baseline documents.** At the start of the audit they were untracked at the repository root. The user then moved them into `docs/` under their original long filenames. On 2026-12-18 they were committed on `launching-soon` and renamed with `git mv` (founder decision D17). Their content is unchanged.

| Path required by the milestone prompt | Status |
|---|---|
| `docs/PRD.md` | ✅ renamed from `docs/Last_Promise_Events_PRD_v2.md` (PRD v2.0, 2026-12-17) |
| `docs/TRD.md` | ✅ renamed from `docs/Last_Promise_Events_TRD_v1.md` (TRD v1.0, 2026-12-17) |
| `docs/RELEASE_1_MILESTONES.md` | ✅ renamed from `docs/Last_Promise_Events_Release_1_Milestones_Claude_Prompt.md` (v1.0, 2026-12-17) |

## 1. Executive summary

- **Product.** The repository holds a **marketing website with a managed-event enquiry pipeline** and a single-admin inbox. On branch `launching-soon` it also holds a **vendor-marketplace backend and Expo customer app**, built 24 Nov–16 Dec 2026 before PRD v2 existed.
- **Fit with the PRD.**
  - PRD v2 places the marketplace in **R2/R3** and excludes it from R1.
  - The R1 commerce core does **not exist**: event catalogue, ticketing, inventory, payments, QR and check-in.
  - Neither do staff RBAC, operations, finance or reporting.
- **Architecture vs the TRD.**

  | | TRD target | Repository today |
  |---|---|---|
  | Clients | Customer web, separate admin web, mobile | Customer web with admin inside it, mobile |
  | Backend | NestJS API + BullMQ worker | Next.js route handlers inside the website |
  | Data and services | PostgreSQL, Redis, S3 | PostgreSQL only; local-disk uploads |
  | Tooling | Monorepo, CI | Shared packages without workspaces; no CI |

  The PostgreSQL + Prisma choice and many code-level conventions **match** the TRD and should be kept.
- **Operations.** Production (Ubuntu VPS + nginx) was recorded **down with 502 on 2026-12-16 (open incident)**. There is no CI, health endpoint, monitoring or backup evidence.
- **Immediate hazard.** The checked-out branch `development` has **no `.gitignore`**. At the start of the audit a real `.env` sat untracked in the working tree. It was no longer present by the end of the audit (removed outside this audit), but the missing `.gitignore` remains.
- **Quality gates** (`launching-soon`, scratch copy):

  | Gate | Result |
  |---|---|
  | Lint, tests (12/12), production build | Pass |
  | Mobile typecheck and lint | Pass |
  | Root `tsc --noEmit` on a fresh checkout | **Fails** because the committed Prisma client is stale. It passes after `prisma generate`. |
  | `npm audit` | Reports 1 critical and 3 high advisories in the Prisma CLI and `cross-spawn` chain (details in §7) |

**Recommendation: PASS WITH ACCEPTED RISKS for Phase 0.** The audit is complete. Phase 1 is **BLOCKED** until the founder decides D1–D5 and D14 (`RELEASE_1_EXECUTION_PLAN.md` §6).

## 2. Git and branches

| Ref | Head | Date | Content |
|---|---|---|---|
| `development` (checked out; = `origin/development`) | `b6cbf97` | 2026-11-17 | `readme.md` only. **No `.gitignore`.** |
| `main` (= `origin/main`, `origin/HEAD`) | `eb422d5` | 2026-11-24 | Website + enquiry pipeline + single admin (99 files) |
| `origin/launching-soon` (no local branch) | `38a298f` | 2026-12-16 | `main` + mobile app + shared packages + marketplace backend + launch docs (331 files; +26,279 / −194 vs `main`) |

- **History is linear:** `b6cbf97 → b810be5 → eb422d5 (main) → 104dce8 → ba2cb57 → e42612d → 9ee131e → 38a298f (launching-soon)`. That means `launching-soon` is a fast-forward of `main`.
- **Working tree (`development`) at audit start:** untracked `.env` and the three product documents. **At audit end:** only `docs/` is untracked (the product documents plus this deliverable set). `.env` is gone.
- **`.env` contained these keys** (names only): `DATABASE_URL`, `DIRECT_URL`, `ADMIN_EMAIL`, `ADMIN_PASSWORD_HASH`, `ADMIN_SESSION_SECRET`, `IDEMPOTENCY_SECRET`, `RATE_LIMIT_HASH_SECRET`, `NEXT_PUBLIC_SITE_URL`, `PORT`.
- **Remote:** `origin` = GitHub `raviraja03/last-promise-events`. Older docs mention local `feat/mobile-foundation`; it is absent from this clone.
- **Baseline recommendation (D1):** use `origin/launching-soon` as the R1 baseline. This document audits it, and the `main`-only differences are noted where relevant.

### 2.1 D1 verification (2026-12-18, after the founder decision)

The founder decided: "Use `launching-soon` as the Release 1 development branch. Verify the working tree is clean and confirm the exact commit before starting." The checks were read-only:

| Check | Command | Result |
|---|---|---|
| Remote branch head | `git ls-remote origin refs/heads/launching-soon` | `38a298f3f88c2939cd3136e7113cb58a51c4bd3d` |
| Local tracking ref | `git rev-parse origin/launching-soon` | `38a298f3f88c2939cd3136e7113cb58a51c4bd3d` (matches the remote) |
| Checked-out branch | `git branch --show-current` | `development` (**not** `launching-soon`; no local `launching-soon` branch exists) |
| Working tree | `git status --short` | `?? docs/`: **not clean** (the untracked PRD, TRD, Milestones and this deliverable set; nothing else) |

**Conclusion.** The commit is confirmed as `38a298f`. The working tree is **not clean** only because of the untracked documentation. No checkout, commit or branch creation was made, because that would start Phase 1.

**Proposed first Phase 1 step (gate G1):**
1. `git switch -c launching-soon --track origin/launching-soon` (the untracked `docs/` carries over unchanged).
2. Re-verify that `HEAD = 38a298f`.
3. Commit `docs/` on a docs branch off `launching-soon`.
4. Ask for approval before any push.

## 3. Applications, packages and tooling

| Component | Exists? | Location | Framework (resolved versions) |
|---|---|---|---|
| Customer web | Yes (marketing + enquiry; no customer area) | repository root `src/app` | Next.js **16.4.6** (Turbopack), React **19.3.0**, Tailwind **4.3.5**, motion 14, lucide-react |
| Admin web | **Embedded**, not separate | `src/app/admin`, `src/app/api/admin` | same app |
| API | **Next.js route handlers** (63 route files) | `src/app/api/**`, logic in `src/server/**`, `src/lib/**` | Next 16.4.6, zod **4.6.7** |
| Worker | **No** | — | — |
| Mobile (Android/iOS) | Yes | `apps/mobile` | Expo **58.0.26**, React Native **0.88.1**, expo-router **58.0.32**, React 19.3.0, TanStack Query 5, Zustand 5, react-hook-form 7 |
| Shared packages | Yes, **no workspaces** (tsconfig paths + Metro resolver) | `packages/{brand,contracts,api-client,mobile-core,ui-native,utils}` | plain TS source |
| ORM / DB | Yes | `prisma/schema.prisma`, `prisma7.config.ts` | Prisma **7.10.1** (`prisma-client` generator, `@prisma/adapter-pg`, `pg` 8), PostgreSQL |
| Package manager | npm (two lockfiles: root, `apps/mobile`) | — | Audit machine: Node **v26.15.0**, npm **11.21.3**. `engines.node >=22.6.0` |
| TypeScript | Two majors | — | Web **5.9.3**, mobile **6.0.3**, `strict: true` on both |
| Lint | ESLint **9.39.5** (npm reports **no longer supported**), `eslint-config-next` 16.4.6, `eslint-config-expo` 58 | `eslint.config.mjs`, `apps/mobile/eslint.config.mjs`, `packages/eslint.config.mjs` | — |
| Tests | `node:test` with `--experimental-strip-types`, 2 files, 12 tests | `tests/` | Unit only |
| CI/CD | **None** (no `.github/`) | — | — |
| Container / infrastructure | **None** (no Dockerfile, compose, systemd, nginx config, `eas.json`) | — | — |

**Root scripts:**
- `dev` and `start`: `node scripts/run-next.mjs` (reads `PORT` from `.env`)
- `build`: `prisma generate && next build`
- `db:generate`, `db:migrate` (`prisma migrate deploy`)
- `admin:hash-password`, `lint`, `test`

**Mobile scripts:** `start`, `android`, `ios`, `lint` (which includes `packages/`), `typecheck`, `doctor`.

**Version support status was not verified against vendor support policies in Phase 0** (no external calls). This is a Phase 1 task (RISK-T09).

## 4. Architecture as found

```text
Browser ──► nginx (VPS) ──► Next.js (repository root)
                              ├─ public pages (/, /services, /services/[slug], /contact)  — SSG/static
                              ├─ /admin/*  (single env admin, cookie session)
                              ├─ /api/enquiries, /api/admin/*        (legacy JSON shape {error})
                              └─ /api/v1/*  (bearer sessions; envelope {error{code,message,fields},requestId})
Expo app (apps/mobile) ──HTTPS──► /api/v1/*
Next.js ──► PostgreSQL (Prisma 7)        local disk ./storage (uploads)
```

**Layering in `src/`:**
- `app/` holds the routes.
- `server/` holds server-only domain and http helpers (`import "server-only"`).
- `lib/` holds the legacy admin auth, Prisma client and rate limiter.
- `features/enquiries` holds the shared zod schema.
- `components/` and `data/` hold the static content.

**Code quality is generally good:**
- zod `strictObject` on every input, bounded body readers, parameterised raw SQL.
- No `dangerouslySetInnerHTML`, no `any` in hand-written code.
- Conditional-update state transitions, keyed-HMAC secrets, anti-enumeration auth.
- Structured (JSON-string) error logs without PII.

## 5. Database

| Migration | Branches | Tables |
|---|---|---|
| `20261117090000_event_enquiries` (95 lines) | `main`, `launching-soon` | `event_enquiries`, `enquiry_activity`, `admin_sessions`, `rate_limit_buckets` |
| `20261216104823_marketplace_foundation` (760 lines) | `launching-soon` | Identity: `users`, `user_profiles`, `user_sessions`, `auth_tokens`, `push_devices`, `audit_log`, `media_assets`. Marketplace: `service_categories`, `businesses`, `business_members`, `business_verifications`, `verification_documents`, `vendor_services`, `portfolio_items`, `portfolio_media`, `saved_businesses`, `events` (personal plans), `enquiries` (consumer→vendor), `conversations`, `messages`, `conversation_reads`, `quotations`, `quotation_items`, `bookings` (vendor), `booking_status_history`, `availability_blocks`, `notifications`, `reviews` |

**Conventions** (keep them; ADR-005):
- UUID primary keys and `snake_case` names.
- `timestamptz`.
- VARCHAR + **CHECK** status constraints. 31 CHECKs in the marketplace migration, for example `users.platform_role IN ('USER','SUPPORT','ADMIN')`.
- BigInt paise money with an amount CHECK.
- An `updated_at` trigger in the first migration.

**Issues:**
1. **Unknown production migration state** (RISK-D04).
2. **Name collisions** with the TRD domain map: `events`, `bookings`, `enquiries` (ADR-005 §4).
3. **Tracked and stale generated client.** `src/generated/prisma/*` is tracked on both branches even though `.gitignore` lists it. The tracked copy contains only the 4 first-migration models (`AdminSession`, `EnquiryActivity`, `EventEnquiry`, `RateLimitBucket`), so a fresh checkout **fails `tsc`** until `prisma generate` runs (§7).
4. **No R1 tables.** None for catalogue, inventory, orders, payments, tickets, RBAC, CRM beyond enquiries, operations, CMS, support or settings.
5. **No retention or cleanup jobs** for sessions, rate-limit buckets or auth tokens.

## 6. Authentication, authorisation and security controls

| Control | Finding | Evidence |
|---|---|---|
| Staff/admin auth | One env identity (`ADMIN_EMAIL`, scrypt `ADMIN_PASSWORD_HASH`). Opaque 32-byte cookie token, HMAC-hashed in `admin_sessions`, 12 h, `HttpOnly`, `Secure` in production, `SameSite=Lax`. Login limited to 8 per 15 min per IP hash. | `src/lib/admin-auth.ts`, `src/app/api/admin/session/route.ts` |
| Staff RBAC / MFA | **None** | — |
| Customer auth (mobile only) | Email + password (scrypt), 6-digit email codes (HMAC, 15 min, 5 attempts), anti-enumeration, DUMMY_HASH timing equalisation, per-IP and per-email rate limits. Bearer session 30 d idle / 180 d absolute, **no refresh rotation**. Sessions revoked on reset and deletion. | `src/server/auth/*`, `src/app/api/v1/auth/*` |
| Vendor authorisation (R2 scope) | Business membership rank `OWNER > MANAGER > STAFF`. Non-members get 404. | `src/server/authz.ts` |
| Route guard coverage | All 63 route files checked. Every non-public handler calls `requireUser`, `requireMembership`, `getAdminSession` or `conversationForUser`. The 10 unguarded handlers are intentionally public: auth endpoints, `/api/enquiries`, `/api/v1/categories`, `/api/v1/vendors`. | grep across `src/app/api` |
| CSRF | Admin and legacy routes check `Origin` against `NEXT_PUBLIC_SITE_URL`. v1 uses bearer tokens, so it is not CSRF-exposed. | `src/lib/enquiries/security.ts` |
| Client IP for rate limits | v1 uses `TRUSTED_IP_HEADER` (default `x-real-ip`) ✅. Legacy enquiry and **admin login** use the first `X-Forwarded-For` entry. That is **spoofable** behind nginx unless overwritten (RISK-S04). | `src/server/request.ts` vs `src/lib/enquiries/security.ts` |
| Security headers | CSP (`'unsafe-inline'` for scripts and styles; dev adds eval), HSTS 1 y (no includeSubDomains), XFO DENY, nosniff, Referrer-Policy, Permissions-Policy, COOP, `poweredByHeader: false` | `next.config.ts` |
| Uploads | Magic-byte type sniffing, 10 MB cap, role-gated, PRIVATE/PUBLIC visibility. Served with `nosniff` + sandbox CSP. **Local disk, no re-encoding.** | `src/app/api/v1/uploads`, `src/app/api/v1/media/[id]`, `src/server/storage.ts` |
| Secrets handling | Each secret is required to be at least 32 characters. Failures are logged by name only and return 503. No boot-time env validation. | `src/server/secrets.ts` |
| Logging | `console.*` with JSON strings (16 call sites). The v1 handlers have request IDs. Admin email is logged on enquiry updates. | `src/server/http.ts` |
| Indexing | Admin layout `noindex`. `robots.ts` disallows `/admin` and `/api/admin`. **The domain is hard-coded** in `layout.tsx`, `robots.ts` and `sitemap.ts`. | — |

## 7. Verification commands and results

**Where:** a scratch copy of `origin/launching-soon` @ `38a298f` (`git archive`), outside the repository. Windows 11, Git Bash, Node v26.15.0, npm 11.21.3. Install by `npm ci` (root and `apps/mobile`). The repository working tree was not touched.

| # | Command (from the copy root unless noted) | Exit | Result |
|---|---|---|---|
| 1 | `npm ci --no-audit --no-fund` | 0 | 515 packages. Warning: `eslint@9.39.5` "no longer supported". |
| 2 | `cd apps/mobile && npm ci --no-audit --no-fund` | 0 | 777 packages. Same ESLint warning. |
| 3 | `npx tsc --noEmit` (fresh checkout, before generate) | **2** | **FAIL.** ~26 errors in `src/server/{views,notify,auth/me}.ts`, such as `Namespace … has no exported member 'BusinessInclude'`. Cause: the tracked, stale `src/generated/prisma` lacks the marketplace models. |
| 4 | `npm run lint` | 0 | PASS |
| 5 | `npm test` | 0 | PASS: 12/12 (8 enquiry schema and HMAC, 4 quotation and booking domain) |
| 6 | `npm run build` (`prisma generate && next build`) | 0 | PASS. Static `/`, `/services`, robots and sitemap; SSG for 5 `/services/[slug]`; all API and admin routes dynamic. |
| 7 | `npx tsc --noEmit` (after #6 regenerated the client) | 0 | PASS. Confirms that #3 is a stale-artefact problem, not a code error. |
| 8 | `cd apps/mobile && npm run typecheck` | 0 | PASS |
| 9 | `cd apps/mobile && npm run lint` (app + `packages/`) | 0 | PASS |
| 10 | `npm audit --omit=dev` | 1 | 4 vulnerabilities (1 critical, 3 high). **critical:** `cross-spawn` (Windows command and argument injection; transitive). **high:** `effect` ReDoS → `@prisma/config` → `prisma` (the CLI). npm's only fix downgrades Prisma to 6.12 (breaking), so it was **not applied**. |
| 11 | `npm audit` | 1 | 5 (1 low, 3 high, 1 critical). Adds `minimatch` (low) via `@typescript-eslint`. |
| 12 | `cd apps/mobile && npm audit --omit=dev` | 1 | 4 (1 critical, 3 moderate). `cross-spawn` (critical, Windows), plus `minimatch` (moderate) via `@expo/fingerprint` → `expo`. npm's fix is a breaking downgrade to Expo 52, **not applied**. |

**Not run in Phase 0:**

| Not run | Reason |
|---|---|
| `expo-doctor` | Needs network to Expo services |
| iOS/Android builds and device tests | No simulators or devices in scope |
| `prisma migrate status` | Needs a database; not authorised |
| HTTP smoke tests against `next start` | The DB-backed routes need a database, and local writes to the rate-limit table occurred in an earlier audit |
| Production reachability checks | No external calls |

**Assessment of the advisories:**
- The `cross-spawn` paths are Windows-specific. Production is Ubuntu, but developer machines (including this one) run Windows.
- The `effect` and Prisma chain is in CLI tooling used at build and migrate time.
- None of these is in a request-handling path, from reading the dependency chains. **Track all of them as RISK-S07.** Re-evaluate on each Prisma and Expo patch release rather than downgrading.

## 8. UI system

- **Web.**
  - Tailwind v4 CSS-first theme (`src/app/globals.css` `@theme inline`: ivory, champagne, charcoal, taupe, gold; fonts Outfit and Manrope via `next/font/google`).
  - An unlayered `h1–h3 { font-weight: 800; text-transform: uppercase }` rule overrides utilities site-wide.
  - Unused backup files: `Hero.backup.tsx`, `Navbar.backup.tsx`, `globals.backup.css`.
  - Category label maps are duplicated in four files.
- **Mobile.**
  - `@lp/brand` tokens (colours, typography, spacing, motion, accessibility rules) and `@lp/ui-native` primitives: Screen, AppText, Button, Card, ChipGroup, TextField, Badge, Empty, Error and Loading states, Notice, Logo.
  - Native tabs.
  - The app icon is reportedly Expo placeholder artwork (`docs/LAUNCH_PLAN.md`).
- **Accessibility.**
  - Good basics: skip link, labels, `aria-invalid`, reduced motion, focus trap, `accessibilityRole`.
  - No automated audits. Contrast is unmeasured.
- **Content.** The portfolio is honestly labelled a "concept gallery". The image licences are undocumented, and several images are byte-identical duplicates. **No content should be invented** (About, testimonials, clients).

## 9. Existing documentation in the repository (`launching-soon`)

| Doc | Nature | Phase 0 view |
|---|---|---|
| `docs/PHASE_04_SETUP.md` | Setup for the enquiry system | Still useful. Fold into the runbooks. |
| `docs/LAUNCH_PLAN.md`, `docs/MOBILE_ARCHITECTURE.md` | Mobile plan, 2027-01-01 target | **Superseded** by PRD v2 (mark historical) |
| `docs/launch/PROJECT_AUDIT.md`, `IMPLEMENTATION_PLAN.md`, `PRODUCTION_CHECKLIST.md` | Website launch audit (2026-12-10/14), with "R1/R2" meaning website gates | Valuable evidence. **The R1/R2 terminology conflicts** with the PRD releases (C7). |
| `docs/launch/INCIDENT_2026-12-16_502.md` | Open production incident | **Act on it** (D14) |
| `docs/mobile/*` (8 docs) | Marketplace requirements, contracts, DB design, plan | **Superseded for R1** (ADR-011). Keep for R2. |

## 10. Deployment and environment

- **Production.** Ubuntu VPS (nginx 1.24, Let's Encrypt for apex and `www`), per the incident doc. There is no deployment automation, and the process was likely started manually. The incident doc records that `.env` was missing on the server.
  - **Externally re-verified 2026-12-18 (D14, read-only):**
    - DNS → `168.231.125.243`.
    - TLS is valid until 2027-03-03.
    - nginx/1.24.0 returns its default 502 page on all 10 probed paths in 0.7–2.1 s.
    - HTTP redirects to HTTPS with a 301.

    The upstream application is not answering. Details are in `INCIDENT_502_DIAGNOSIS.md`. (This supersedes the Phase 0 note that no external endpoints were called: these GET/HEAD requests were made only after the D14 authorisation.)
- **Environments.** Only local (`127.0.0.1` Postgres per the prior audit) and production. **No staging.**
- **Environment variables** (`.env.example`):
  - **Web:** `DATABASE_URL`, `DIRECT_URL`, `ADMIN_EMAIL`, `ADMIN_PASSWORD_HASH`, `ADMIN_SESSION_SECRET`, `IDEMPOTENCY_SECRET`, `RATE_LIMIT_HASH_SECRET`, `NEXT_PUBLIC_SITE_URL`, `PORT`, `USER_SESSION_SECRET`, `EMAIL_DRIVER`, `STORAGE_DRIVER`, `STORAGE_LOCAL_DIR`, `TRUSTED_IP_HEADER`.
  - **Mobile:** `EXPO_PUBLIC_API_BASE_URL` only.
  - The local `.env` lacks the v1 keys (`USER_SESSION_SECRET`, `EMAIL_DRIVER`, `STORAGE_*`, `TRUSTED_IP_HEADER`), so the v1 API would answer 503 locally.

## 11. Folder structure (`launching-soon`, excluding `node_modules`, `public/` images and generated files)

```text
.
├─ .env.example  .gitignore  AGENTS.md  README.md (create-next-app boilerplate)
├─ package.json  package-lock.json  next.config.ts  tsconfig.json  tsconfig.tsbuildinfo (tracked)
├─ eslint.config.mjs  postcss.config.mjs  prisma7.config.ts  next-env.d.ts
├─ prisma/
│  ├─ schema.prisma (32 models)
│  └─ migrations/{20261117090000_event_enquiries, 20261216104823_marketplace_foundation}/
├─ scripts/{run-next.mjs, hash-admin-password.mjs}
├─ tests/{enquiry-schema.test.ts, marketplace-domain.test.ts}
├─ src/
│  ├─ app/
│  │  ├─ page.tsx, layout.tsx, error.tsx, global-error.tsx, not-found.tsx, robots.ts, sitemap.ts
│  │  ├─ services/(page, [slug]/{page,not-found}), contact/page.tsx
│  │  ├─ admin/{page, layout, loading, login, enquiries[/[id]], vendors, reviews}
│  │  └─ api/
│  │     ├─ enquiries/route.ts
│  │     ├─ admin/{session, enquiries[/[id]], reviews/[id], verifications/[id]}
│  │     └─ v1/{auth/*, me/*, categories, vendors/*, events/*, enquiries/*, quotations/*,
│  │            bookings/*, conversations/*, notifications/*, uploads, media/[id],
│  │            businesses/[businessId]/{services,portfolio,quotations,enquiries,bookings,
│  │            calendar,availability-blocks,reviews,verification,dashboard}}
│  ├─ components/{Navbar, Hero, Experience, Services, ContactCTA, Footer, *.backup.tsx,
│  │              admin/*, enquiries/EnquiryForm, portfolio/*, services/*}
│  ├─ data/{services.ts, portfolio.ts}
│  ├─ features/enquiries/{schema.ts, idempotency.ts}
│  ├─ lib/{prisma.ts, admin-auth.ts, enquiries/{rate-limit,security,notifications}.ts}
│  ├─ server/{http, authz, admin, bookings, conversations, email, notify, idempotency,
│  │          portfolio, quotations, references, request, secrets, storage, views}.ts
│  │   ├─ auth/{session, password, codes, me}.ts
│  │   └─ domain/{bookings, quotes}.ts
│  └─ generated/prisma/** (tracked, stale)
├─ packages/{brand, contracts, api-client, mobile-core, ui-native, utils}/src/** + README.md
├─ apps/mobile/
│  ├─ app.json  package.json  package-lock.json  metro.config.js  tsconfig.json  eslint.config.mjs
│  └─ src/
│     ├─ app/ (32 route files: (auth)/*, (tabs)/{home,explore,events,inbox,profile},
│     │        (account)/{account/*, booking, chat, enquire, enquiry, event/*, quotation, review,
│     │        notifications}, vendor/[slug], verify-email, session-loading, index)
│     ├─ features/{auth, bookings, catalog, enquiries, events, inbox, notifications}
│     └─ shared/{api, config, format, forms, ui}
└─ docs/{LAUNCH_PLAN, MOBILE_ARCHITECTURE, PHASE_04_SETUP}.md, launch/*, mobile/*
```

## 12. Database integrity audit (detail)

| Item | Finding |
|---|---|
| Keys | UUID PKs on every entity table (composite PKs on join tables). **47 foreign keys** in the marketplace migration and 1 in the enquiry migration. |
| Delete behaviour | 35 FKs `ON DELETE CASCADE`, 8 `RESTRICT` (bookings → quotation, event, business, consumer), 4 `SET NULL`. Account deletion is a **soft delete** (status `DELETED` plus anonymisation in `DELETE /api/v1/me`), so the cascades are not triggered in normal operation. A hard delete of a user would still cascade into enquiries, quotations, messages and reviews. **Risk:** an operator running a manual `DELETE` loses history. Mitigation: the runtime role gets no `DELETE` on `users`. |
| Indexes | 7 in migration 1 and 48 in migration 2, covering the main access paths (status + date, owner + date, unique references and idempotency hashes). There is **no full-text index** (vendor search uses `ILIKE '%q%'`, which does not scale). |
| Constraints | 31 CHECK constraints (statuses, amounts ≥ 0, rating 1–5, date ranges) plus UNIQUE references and idempotency keys. ✅ |
| Seeders | **No seed script.** The `service_categories` rows are inserted **inside the migration**, which mixes reference data with DDL. R1 adds idempotent seeds (`API_AND_DATABASE_PLAN.md` §7). |
| Transactions | 19 `$transaction` uses. 1 `SELECT … FOR UPDATE` (admin enquiry update). Concurrency relies mainly on conditional `updateMany … where status=` patterns, which is correct for state machines. |
| Data integrity risks | 1. A stale tracked Prisma client. 2. Unknown production migration state. 3. The `audit_log` table is mutable by the runtime role. 4. Customer data on `event_enquiries` is not linked to `users` (dedupe needed in CRM). 5. Dates without timezones. |

## 13. Frontend audit (customer web)

| Topic | Finding |
|---|---|
| Routing | App Router. Static marketing routes, SSG service pages, dynamic admin and API. Root `error.tsx`, `global-error.tsx` and `not-found.tsx` exist on `launching-soon`. |
| Layout | A single root layout with next/font. Navbar and Footer composed per page. |
| Component organisation | `components/` by section, plus `admin/`, `enquiries/`, `portfolio/` and `services/` folders. **Duplicates:** `Hero.backup.tsx`, `Navbar.backup.tsx`, `globals.backup.css`. Label maps are repeated in four files. |
| State management | Local React state only (no global store). The admin list uses client fetch. |
| API integration | `fetch` to the legacy `/api/*`. The web does not use `@lp/api-client`. |
| Forms and validation | The enquiry form validates each step client-side and re-validates on the server with the same zod schema. ✅ |
| Responsive | Tailwind responsive classes. Admin tables collapse to cards on mobile. |
| Error and loading | Root error and not-found pages, an admin `loading.tsx`, and busy and error states in the forms. |
| Auth handling | Admin cookie only. No customer auth on web. |
| SEO | Per-page metadata and canonical URLs, robots, sitemap, OG on service pages. Domain hard-coded. No JSON-LD. |

## 14. Mobile audit

| Topic | Finding |
|---|---|
| Setup | Expo 58, CNG, React Compiler and typed routes enabled. iOS and Android only. |
| Navigation | expo-router with `Stack.Protected` guards. Guest browsing allowed. Native tabs. |
| Authentication | Email and password login and registration, email code verification, reset. A 401 clears the session and the Query cache. |
| API integration | `@lp/api-client` with a bearer token and the `/api/v1` prefix. HTTPS enforced except localhost. Idempotency keys generated (with a `Math.random` fallback when `crypto.getRandomValues` is missing, which is minor). |
| Secure storage | `expo-secure-store` holds the session token only. ✅ |
| Push readiness | **Not ready.** No `expo-notifications`, no registration endpoint, no credentials. |
| Deep linking | Custom scheme `lastpromise` only. No universal or App Links. |
| Payment hand-off | **Not ready.** No in-app browser or auth-session dependency, and no return route. |
| Build and release | **Not ready.** No `eas.json`, no EAS project ID, placeholder icon (per earlier docs), store accounts unverified. |
| Verification | Typecheck and lint pass. **Not launched on a simulator or device in Phase 0.** |

## 15. Admin application audit

| Topic | Finding |
|---|---|
| Authentication | One env credential (scrypt). HMAC-hashed DB session, 12 h, revocable. Login rate limited by a spoofable IP. |
| Dashboard | Enquiry counts by status and category, and recent enquiries (13 count queries per load). |
| Navigation | `AdminNavigation` component with enquiries, vendors and reviews. Not permission-aware. |
| User management | None |
| RBAC (module, action, resource) | **None.** Every admin session can do everything. |
| Audit logs | Partial (see §5 and ADM-20). No UI. |
| Session management | Logout revokes. No session list or force logout. |

Because RBAC does not exist, its complete architecture is specified in ADR-007 and `API_AND_DATABASE_PLAN.md` §5.

## 16. Technical debt

1. Stale **tracked** generated Prisma client and `tsconfig.tsbuildinfo`.
2. Two error-response shapes (legacy `{error}` vs the v1 envelope).
3. Two IP-derivation helpers, one of them unsafe (RISK-S04).
4. Backup component and CSS files, and unused boilerplate SVGs in `public/`.
5. Duplicated label maps.
6. The domain is hard-coded in three files.
7. An unlayered global heading CSS rule overrides Tailwind utilities.
8. Two TypeScript majors, an EOL ESLint, and `@types/node@20` vs Node 22+.
9. The README is create-next-app boilerplate.
10. Reference data is seeded inside a migration.
11. No env validation at boot.
12. `console.*` used as the logger.
13. Admin dashboard N+1-style count queries (acceptable now).
14. Vendor search uses `ILIKE` without a full-text index.
15. Marketplace code makes up most of the backend (ADR-011).

## 17. Conclusions feeding the other deliverables

| Topic | Where it is covered |
|---|---|
| Module-by-module mapping (the 34-module matrix with status labels, and the 97 PRD IDs) | `RELEASE_1_GAP_ANALYSIS.md` |
| Backend modules, endpoint inventory, ERD, RBAC schema, workflows, migration strategy | `API_AND_DATABASE_PLAN.md` |
| Architecture decisions and the conflicts needing founder decisions | `ADR/` (ADR-001 to ADR-011) |
| Phases, estimates, dependency graph, founder decisions and external accounts | `RELEASE_1_EXECUTION_PLAN.md` |
| Risks with owners and mitigations | `RISK_REGISTER.md` |

**Recommended target structure** (ADR-001): move to `apps/{customer-web,admin-web,mobile,api,worker}` + `packages/{contracts,api-client,brand,utils,db,config,mobile-core,ui-native}`.

**Preserve:**
- the Prisma/Postgres conventions
- the identity flows
- the zod contract approach
- the mobile shell
- the website and enquiry intake

# Implementation Plan — Consumer & Partner Mobile Platform

**Date:** 2026-12-16
**Prerequisite:** the website launch plan in `docs/launch/IMPLEMENTATION_PLAN.md`, R1 then R2. The mobile apps call the website's server, so **that server must be healthy first.** It currently returns 502; see `docs/launch/INCIDENT_2026-12-16_502.md`.

**Progress (2026-12-16, Execution Order 01):**
- **M0:** diagnosis done from outside the server. The incident report contains read-only commands for the owner. The root cause is not confirmed without server access.
- **M1: done** (see §5). M2 and every migration are **not approved** and not started.

## 1. Sequence overview

| Milestone | Outcome | Needs approval / blockers | Size (estimate) |
|---|---|---|---|
| **M0** | Website production restored. Decisions taken (§2). | MB1, MB2, MB7 | Ops + 1 decision meeting |
| **M1** ✅ | Shared packages (`@lp/brand`, `@lp/contracts`, `@lp/utils`, `@lp/api-client`, `@lp/mobile-core`, `@lp/ui-native`) wired into `apps/consumer` with no behaviour change. RHF, zod and resolvers added to the app. | ⚠ MB9: adding `packages/` and path aliases | 2 days |
| **M2** | Identity backend: migration 1, the `/api/v1` HTTP layer (envelope, errors, rate limit, idempotency), auth and `me` endpoints, the email provider for verification and reset, and the T6 IP-header fix. | ⚠ Migration 1 (MB9); MB2 staging database; MB3 email | 4–5 days |
| **M3** | Consumer auth live: login, register, verify, forgot and reset, profile, logout, delete account. Push token registration. | MB6 for push (the rest proceeds without it) | 3 days |
| **M4** | `apps/partner` scaffolded on the same SDK pins and packages: auth screens, business switcher, guards. | ⚠ Create the app; MB5 bundle ID | 2 days |
| **M5** | Businesses and verification: migration 2, uploads (MB4), partner business registration and verification submission, admin verification queue on the website. | ⚠ Migration 2; MB4; MB7 (document list) | 5 days |
| **M6** | Catalogue and discovery: migration 3, partner services and portfolio, consumer Explore, Vendor details and Saved. | ⚠ Migration 3; MB7 (category taxonomy) | 5 days |
| **M7** | Events, enquiries, inbox: migration 4, consumer My Events, enquiries and Inbox, partner Leads and Inbox, notifications rows. | ⚠ Migration 4 | 6 days |
| **M8** | Quotations: migration 5, partner quotation builder and versions, consumer review, accept and decline. | ⚠ Migration 5 | 4 days |
| **M9** | Bookings and calendar: migration 6, the state machine, partner bookings and calendar, consumer bookings. | ⚠ Migration 6; MB7 (cancellation policy) | 4 days |
| **M10** | Notifications and reviews: migration 7, Expo push fan-out and the cron retry sweep, notification centres, reviews with vendor reply, admin moderation. | ⚠ Migration 7; MB6 | 4 days |
| **M11** | Hardening and release: authorisation test suite, accessibility pass, performance pass, crash reporting, EAS production builds, TestFlight and Play internal testing, store listings, privacy labels. | MB5, MB6, MB8 | 5 days + store review |

Notes on these estimates:
- **One full-stack developer.** M4 can run in parallel with M3, and partner and consumer screens within M6–M9 can run in parallel with a second developer.
- **No calendar dates are committed** until M0's blockers are cleared.

## 2. Product decisions

**Decided (Execution Order 01, 2026-12-16):**
1. **Marketplace model:** open vendor applications with **mandatory admin verification**. `POST /businesses` is open to any verified user; the business stays invisible until an admin approves it.
2. **Listing:** only approved (VERIFIED, ACTIVE, published) vendors are publicly listed.
3. **Guest browsing is permitted.** Explore, vendor discovery and vendor details are public routes in the Consumer app; the catalogue endpoints are already public in API_CONTRACTS.md §4. This replaces the earlier default of "login required".
4. **Authentication is mandatory** for enquiries, bookings and personal event management (and for messaging, quotations, saved vendors and profile).
5. **No in-app payments in Phase 1.** A booking records an agreement only.
6. **Reviews need admin moderation** before publication: they are created as `PENDING_MODERATION`.
7. **Vendor cancellation** requires a reason and **notifies admins** (notification row plus audit log entry).
8. **Shared identity:** one account works in both apps.
9. **Partner app name:** Last Promise Partner.
10. **Logo:** the final logo is preserved unchanged.

**Still open (each needs separate approval):**
- **Vendor category taxonomy.** The seed list for `service_categories`; it must be supplied by the business, not invented.
- **Verification documents** required per business type.
- **Retention policy** for verification documents and deleted accounts.
- **Final cancellation policy** text and rules.
- **Partner app icon variant** (the logo itself unchanged).

## 3. Definition of done (per milestone)

A milestone is done only when all of these hold:
- **Checks pass.** Web `npm run lint`, `npm test` and `npm run build` all pass. Each app passes `npm run typecheck` and `npm run lint`.
- **Authorisation is tested.** New endpoints have authorisation tests, including at least one negative cross-tenant case.
- **Migrations are reviewed.** The SQL is checked (no destructive statements), applied to staging and verified.
- **Shown working.** Screens are demonstrated on the iOS simulator and an Android emulator, against staging.
- **Docs are updated.** API_CONTRACTS.md matches `@lp/contracts`, and the checklist is updated.
- **Safe.** No secrets in the repo. No mock authentication. No placeholder data presented as real.

## 4. Exact commands for the next phase

### 4.0 M0: restore the website (on the production server, by Ops)

```sh
# On the server, in the deployed checkout (path depends on the server):
cd /path/to/lastpromiseevents
ls -la .env                     # must exist; values with $ escaped as \$
grep -c '^PORT=' .env           # PORT must equal the port nginx proxies to
sudo nginx -T 2>/dev/null | grep -n proxy_pass    # shows the expected upstream port
npm ci && npm run build         # NEXT_PUBLIC_SITE_URL is baked in at build time
npm run db:migrate              # only after confirming DATABASE_URL points at the right DB + backup taken
npm start                       # or restart the process manager (pm2/systemd) that runs it
curl -sI http://127.0.0.1:$PORT/ | head -1     # expect HTTP/1.1 200
```

### 4.1 M1: shared packages (after approval MB9; run from the repository root)

```sh
git switch -c feat/mobile-shared-packages
mkdir -p packages/brand/src packages/contracts/src packages/utils/src \
         packages/api-client/src packages/mobile-core/src packages/ui-native/src

# Consumer app: add the form/validation stack (zod pinned to the web's major)
cd apps/consumer
npm install react-hook-form @hookform/resolvers zod@^4.6.7
npx expo install --check        # report only; do NOT accept SDK upgrades as part of this change
npx expo customize metro.config.js   # then add watchFolders/nodeModulesPaths per ARCHITECTURE.md §2.1
npm run typecheck && npm run lint
cd ../..
npm run lint && npm test && npm run build   # website unaffected
```

### 4.2 M2: identity migration (local database only; after approval)

```sh
# Requires a local PostgreSQL and DATABASE_URL/DIRECT_URL in the root .env pointing at it.
npx prisma validate
npx prisma migrate dev --create-only --name identity_foundation
# Review prisma/migrations/<timestamp>_identity_foundation/migration.sql by hand:
#   - only CREATE TABLE / CREATE INDEX / ADD CONSTRAINT CHECK
#   - no DROP, no ALTER on existing tables
npx prisma migrate dev            # applies to the LOCAL database
npm run db:generate
# Generate the new server secret (do not commit; put it in the server .env):
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

### 4.3 M4: Partner app scaffold (after approval)

```sh
cd apps
npx create-expo-app@latest partner --template default@sdk-58 --no-install
cd partner
npm install
# Align with the consumer app's pins rather than taking newer versions:
npx expo install expo-router expo-secure-store expo-splash-screen expo-status-bar expo-system-ui \
  react-native-safe-area-context react-native-screens react-native-gesture-handler react-native-reanimated
npm install @tanstack/react-query@^5.108.4 zustand@^5.1.0 react-hook-form @hookform/resolvers zod@^4.6.7
cp ../mobile/.env.example .env.example
# Edit app.json: name "Last Promise Partner", slug "last-promise-partner",
#   scheme "lastpromisepartner", ios.bundleIdentifier/android.package "com.lastpromise.partner"
npm run typecheck 2>/dev/null || npx tsc --noEmit
npx expo start --ios
```

### 4.4 EAS setup (once accounts exist, MB5)

```sh
cd apps/consumer  && npx eas-cli@latest login && npx eas-cli@latest init && npx eas-cli@latest build:configure
cd ../partner   && npx eas-cli@latest init && npx eas-cli@latest build:configure
npx eas-cli@latest credentials       # upload APNs key / FCM v1 JSON interactively — never commit them
npx eas-cli@latest build --profile preview --platform all
```

### 4.5 Running the existing Consumer app locally (works today)

```sh
cd apps/consumer
npm install
echo "EXPO_PUBLIC_API_BASE_URL=http://localhost:3000" > .env   # local web server; must be https for real devices
npx expo start --ios         # or --android
```

## 5. Risks

| Risk | Mitigation |
|---|---|
| Website stays down, so the apps have no backend | M0 comes first. A staging server is also needed for app testing. |
| Duplicate React or React Native from shared packages | Option B: peer dependencies only, a single `nodeModulesPaths` per app. Verify with `npx expo-doctor`. |
| Schema churn before product decisions | Freeze each migration only when its milestone starts. Additive-only rule. |
| Cross-tenant data leaks | Ownership enforced in every query. A negative test per endpoint. 404 for anything the caller may not see. |
| Store rejection | Account deletion in the app, privacy labels, demo accounts for reviewers (real accounts on staging, not mock auth), and a working support URL. |
| Expo SDK drift | Both apps pinned to SDK 58. Upgrades happen as their own planned change, never alongside feature work. |

## 5. M1 record (2026-12-16)

**Packages created** (`packages/`, documented in `packages/README.md`):
- `@lp/brand`: tokens and the canonical logo.
- `@lp/utils`: URL helpers.
- `@lp/contracts`: API error schemas.
- `@lp/api-client`: `createApiClient`, `ApiError` and `NetworkError`, moved from the app.
- `@lp/mobile-core`: SecureStore session storage, session store factory and `AppProviders`, moved from the app.
- `@lp/ui-native`: `Screen`, `AppText`, `Button`, `Logo`, `EmptyState`, `ErrorState`, `LoadingState`; the first four built on the app's former components, the others moved.

**Consumer app changes:**
- Screens now use the packages; the moved files were removed from `src/shared` and `src/features/auth/session`.
- The SecureStore key is unchanged (`last-promise.session.v1`), so stored sessions survive the update.
- The app's API client now sends `Authorization: Bearer` whenever a session token exists. No token can exist until M3.

**Dependencies (`apps/consumer`):**
- Added `react-hook-form@^7.93.0`, `@hookform/resolvers@^7.0.21` (peer `react-hook-form ^7.55`, `zod ^3.25 || ^4`) and `zod@^4.6.7` (same version as the website). npm also added `@standard-schema/utils` as a dependency of the resolvers.
- No existing package changed version; the lockfile only re-nested `ajv@6` under eslint.
- Expo SDK 58 pins are unchanged. `npx expo install --check` and Expo Doctor still report the same pre-existing SDK 58 patch and minor drift (`expo` 58.1.3, `expo-router` 58.1.0, `react-native` 0.88.2 and others); it was deliberately not upgraded.

**Design foundation still pending:**
- Brand fonts: Outfit and Manrope need `expo-font` and font files. Not approved in M1.
- Form error and danger colour: none exists in the mobile palette yet; it needs a design decision before the M3 forms.

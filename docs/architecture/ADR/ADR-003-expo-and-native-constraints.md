# ADR-003 — Expo and native constraints

**Status:** Proposed. Marketplace handling is amended for D2 (accepted). Still open: **D6, D10, D13**. · **Date:** 2026-12-18

> **D13 (2026-12-18):** `com.lastpromise.app` is approved **subject to** verifying its availability and confirming that the company controls the Apple Developer and Google Play accounts. It is not assumed available.

## Context

`apps/mobile` (on `launching-soon`) is an Expo SDK 58 app:

| Area | Current state |
|---|---|
| Versions | React Native 0.88.1, React 19.3.0, expo-router 58 with typed routes, React Compiler enabled |
| Native projects | Continuous Native Generation, so no `android/` or `ios/` folders are committed |
| Client libraries | TanStack Query, Zustand, react-hook-form + zod |
| Session storage | The token is kept in `expo-secure-store` (`packages/mobile-core`) |
| Identifiers | Bundle and application ID `com.lastpromise.app` (provisional, ownership unverified). Scheme `lastpromise://` |
| Build and push setup | No `eas.json`, no EAS project ID, no push, no universal or app links |
| API configuration | The API base URL comes from `EXPO_PUBLIC_API_BASE_URL`, and the app refuses non-HTTPS origins except localhost |

**Feature mismatch.** The screens implement the **vendor marketplace** (explore vendors, enquire, quotations, vendor bookings, chat inbox, saved vendors). The PRD's R1 customer app needs these screens instead:

- event discovery
- ticket checkout
- booking history
- QR ticket wallet
- refunds
- support
- notification preferences

**Planned second app.** A second "Partner" app (`apps/partner`) was planned. The PRD defers organizer and vendor portals to R2 and says "No separate native admin app in R1".

## Decision (proposed)

1. **Keep `apps/mobile` as the single R1 customer app** (Expo SDK 58, CNG, expo-router). Do **not** create `apps/partner` in R1.
2. **Reuse the shell.** Keep these:
   - auth screens
   - session store
   - SecureStore
   - API client
   - UI primitives
   - error, loading and empty states
   - account deletion (required by the stores)

   **Marketplace screens are retained, not deleted (D2).** They are isolated behind a build-time flag `EXPO_PUBLIC_FEATURE_MARKETPLACE` (default `false`; `true` only in development and internal preview builds), per ADR-011:
   - With the flag off, the marketplace routes are not registered in expo-router navigation and are not linked from any R1 screen.
   - Their code stays in the bundle so that it continues to compile and its tests keep running.
   - R1 journeys (Phases 4–6 and 9) are added alongside them.
   - The production store build ships with the flag off, so store reviewers and users never see the marketplace.
3. **Payments.** Use the **gateway's hosted checkout, opened in an in-app browser session**, and return to the app through a universal or app link. Verify Razorpay's supported options during merchant onboarding.
   - The app then polls the order status from the API.
   - The **webhook stays authoritative** (ADR-008).
   - A native payment SDK is not recommended for R1: it adds a config plugin and dev-build complexity for no correctness gain.
4. **Push.** Use `expo-notifications` with Expo Push Service or direct FCM/APNs (decided in Phase 9 with D7).
   - Device tokens are registered against the session.
   - Tokens are deleted on logout and on account deletion. The existing `push_devices` table is reusable.
5. **Deep links.**
   - Universal links (iOS, `apple-app-site-association`) and App Links (Android, `assetlinks.json`) are served by customer-web for the event, booking and ticket routes.
   - The custom scheme is kept as a fallback.
6. **Check-in.** **Check-in scanning runs in admin-web on staff devices** (browser camera). It does not run in the customer app, so the customer app requests **no camera permission** in R1.
   - This keeps PRD §3 ("no separate native admin app") and TRD §11 ("camera permission only for authorized check-in workflow") consistent.
   - A dedicated staff app is an R2 option if browser scanning fails the Phase 6 UAT.
7. **Builds.** Use EAS Build and Submit with separate `development`, `preview` and `production` profiles. Signing credentials live in EAS or the owner's store accounts, never in Git.

## Alternatives considered

| Option | Why not chosen |
|---|---|
| Native Razorpay SDK | More native surface, and a dev build is needed for every test. The hosted flow is enough for R1. |
| Staff check-in mode in the customer app | It mixes customer and staff authorisation and adds camera permission and store-review risk. |
| Second Partner app now | That is R2 scope. |

## Consequences

- **Scanner performance.** The admin-web scanner must be proven on the actual check-in devices under poor network conditions (Phase 6 UAT, D10). Offline check-in is **not** claimed until conflict handling is designed (TRD §10).
- **Store prerequisites.** Store accounts, bundle IDs, privacy labels and review credentials are launch prerequisites with external lead time (D13).

## Open questions / founder input

- **D6:** the gateway and checkout mode.
- **D10:** the check-in devices and network contingency.
- **D13:** confirm `com.lastpromise.app` with Apple and Google account access.

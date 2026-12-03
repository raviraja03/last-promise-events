# LAST PROMISE Mobile Launch Plan

**Target:** 2027-01-01  
**Plan date:** 2026-11-24  
**Status:** At-risk until launch scope, store accounts, API contracts, and owners are confirmed.

The target is 38 days from this plan date and includes the year-end holiday period. A production launch is possible only with a small, signed-off feature set, early store submissions, and rapid access to product, backend, design, QA, and store owners. Store review dates are not controllable. Do not describe the date as committed until the release gates below have owners and evidence.

## Day 1 completed

- Audited the repository and confirmed there was no mobile app or nested Git root.
- Added an Expo SDK 58 / React Native 0.88 / React 19.3 iOS and Android shell under `apps/mobile` on the existing feature branch.
- Added public welcome/login/register/recovery/verification routes and protected Home/Explore/My Events/Saved/Profile tabs, with Expo Router guards, root error boundary, TanStack Query and Safe Area providers, Zustand session state backed by SecureStore, central public API-origin config, and normalized API errors.
- Added reusable loading/empty/error states, keyboard-safe and safe-area-aware screen layout, strict TypeScript, and mobile lint/typecheck/Doctor scripts. Product routes remain placeholders.
- Configured proposed identifiers `com.lastpromise.app` for both platforms. Availability and account ownership still need to be verified with Apple Developer and Google Play Console access; no store records were registered.
- Kept the website package, lockfile, backend, database schema, and existing routes unchanged.

Day 1 is infrastructure only. It does not include customer or host product workflows.

## Milestones

| Window | Milestone | Exit evidence |
| --- | --- | --- |
| Nov 24–27 | Foundation | Expo Doctor clean; app opens on one iOS simulator and one Android emulator; identifiers and branding owners assigned; website build green. TypeScript, lint, and Expo Doctor currently pass; simulator/device validation remains. |
| Nov 28–Dec 2 | Scope and contracts | Product signs the launch feature list; backend publishes request/response and auth contracts in the existing Next.js service; privacy/data-retention decisions recorded. |
| Dec 3–10 | Critical customer journey | Implement only the agreed customer journey, likely service discovery and a validated enquiry submission if selected; API and persistence behavior demonstrated against staging. |
| Dec 11–17 | Host operations | Implement host capability only if its authorization contract is approved; validate roles, session expiry/revocation, and audit trail. Otherwise keep host functions out of this release. |
| Dec 18–21 | Release candidate | Accessibility review, iOS/Android device matrix, API failure/offline handling, security review, crash reporting, privacy disclosures, support and rollback runbooks complete. |
| By Dec 22 | Store submission | Signed production builds submitted to Apple and Google with final artwork, store metadata, privacy disclosures, and review credentials. Allow for review rejection and resubmission. |
| Dec 23–31 | Freeze and go/no-go | Only release-blocking fixes; monitor store approval, staged rollout controls, backend capacity, on-call owner, support readiness, and rollback decision. |
| Jan 1 | Target launch | Release only if every go/no-go criterion is met; otherwise move the date rather than bypassing gates. |

## Go/no-go criteria

- Product has signed one launch scope with explicit customer and host roles and excluded features.
- iOS and Android release builds are tested on supported real devices; no unresolved release-blocking crash, data-loss, privacy, security, or accessibility issue remains.
- Mobile API contracts are served by the existing backend, use TLS, enforce authorization server-side, and have staging evidence. No direct database access ships in the app.
- Store IDs, signing, privacy labels, permissions, support contact, legal pages, and review instructions are complete and owned.
- Monitoring, incident response, rollback, backend migration compatibility, support staffing, and launch-day decision owner are confirmed.
- Website build and critical enquiry/admin flows remain healthy after backend changes.

## Risks requiring early decisions

- The existing backend has public enquiry APIs and cookie-based admin sessions, but no established mobile host-authentication contract. Host-facing work is blocked until that contract exists.
- Email and WhatsApp notification delivery is disabled in the existing backend. Do not promise those notifications until a provider and delivery monitoring are implemented.
- The existing database holds enquiry/admin data; retention, deletion/export, consent, and privacy disclosures need product/legal approval before collecting equivalent mobile data.
- The current app icon is Expo-generated placeholder artwork. Approve and replace all store-facing artwork before release; the existing LAST PROMISE logo is used unchanged on the welcome screen and splash screen.
- The mobile production-dependency audit reports repeated moderate [`minimatch` findings](https://github.com/isaacs/minimatch/security/advisories/GHSA-g3hv-75wg-m249) in Expo fingerprint tooling; resolve through an Expo-compatible upstream release or reviewed override before release. The website npm audit timed out at the registry and remains unassessed.
- Apple/Google account access and application-ID availability have not been verified. The configured identifiers are provisional; verify account ownership and availability before registering store records.
- The timeline crosses the holiday period, leaving little time for store review or a second approval cycle.

## Immediate next actions

1. Product owner: define the exact Day 1 launch journey, customer/host roles, and deferred scope by Nov 27.
2. Backend owner: publish the mobile API and authentication contract, including staging origin and failure semantics, by Dec 2.
3. Design/brand owner: approve final app icon, splash, typography, and store assets by Dec 2.
4. Release owner: verify Apple/Google/Expo account access and bundle/application IDs by Nov 27; begin store setup before feature work.
5. QA/security owners: prepare platform/device, accessibility, privacy, and security checklists before the first feature merge.

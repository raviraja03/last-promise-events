# UI/UX QA Report

Date: 2026-12-18 · Branch `feat/mobile-app` (uncommitted working tree) · Expo SDK 58, RN 0.88.1.

## Automated gates
| Check | Result |
|---|---|
| Mobile `tsc --noEmit` | ✅ pass |
| Mobile ESLint (incl. React Compiler rules) | ✅ 0 errors, 0 warnings |
| Root `npm test` (18 tests incl. 6 brand-contrast tests) | ✅ 18/18 |
| Web ESLint + web `tsc` | ✅ pass (website not modified) |
| `expo-doctor` | ⚠️ 19/20. The failing check is SDK patch versions for pre-existing pins (expo 58.0.26→~58.1.4, expo-router, expo-secure-store, expo-splash-screen, expo-status-bar, react-native 0.88.1→0.88.2, react-native-screens, react-native-worklets). These were left as-is per "preserve the existing Expo SDK and dependency pins". The newly added packages match the SDK. |
| Server e2e (66 tests) | Not rerun in this phase. No server code changed. |

## Device validation (rendered and inspected)
**Android emulator** (Pixel 10 Pro XL, API 37, Expo Go), against the local API with a local test account.

| Scenario | Result | Evidence |
|---|---|---|
| 13 core screens, signed in | ✅ | `after/01`–`13` |
| Guest: home, how-it-works, gated tab, welcome, login | ✅ | `after/14`–`18` |
| Keyboard: login fields stay visible, label tap focuses field | ✅ | `after/19` |
| Real login through the UI | ✅ | Lands on Home "Welcome back, Priya" |
| Dark theme (device setting) | ✅ | `after/20`–`22` |
| Filters bottom sheet, save toast, calendar sheet | ✅ | `after/23`–`25` |
| Component library (dev only) | ✅ | `after/26` |
| Font scale 1.3 on Home | ✅ No clipping | `after/27` |
| Font scale 1.3 deeper screens, small screen 720×1280 | ❌ Not completed: Expo Go froze after the configuration changes. The captures were blank and were discarded. | — |

**iOS:** ❌ **Not validated.** An iPhone 18 simulator booted and Expo Go installed, but iOS's "Open in Expo Go?" prompt could not be confirmed without the Simulator app UI, which is unavailable in this environment. No iOS visual claims are made.

## Issues found on device and fixed
1. A capture was blank mid-transition (vendor). Cause: timing in the test, not the app. Recaptured.
2. Footer buttons sat under the Android gesture bar when the screen didn't pad the bottom edge. `Screen` now pads the footer by the safe-area inset.
3. Star glyphs from the symbol font rendered inconsistently. Added a `Stars` component.
4. Cormorant numerals made totals hard to read. Money now uses Manrope tabular figures.
5. The hero scrim showed a seam where two scrims overlapped. Replaced with one even scrim at 0.6.
6. "Continue browsing" was left-aligned and the "See all" link wrapped. Fixed in `TextLink` (`center`, `flexShrink: 0`, and `<Link asChild>` no longer overrides its style).
7. Tapping a field label didn't focus the field. Labels are now pressable.
8. Light status-bar icons over ivory after scrolling. Added `StatusBarScrim`.
9. Automated touch-target audit flagged 40pt chips. Raised to 44pt plus hitSlop. Other flags were labels or non-interactive containers inside larger targets.

## Accessibility summary
- Contrast: automated test, AA for all text tokens in both themes.
- Touch targets: automated audit across Home, Explore, Events, Inbox, Profile, Notifications and Event form. Inbox, Profile and Notifications were clean; chips were fixed.
- Labels: icon-only buttons need a label by type.
- Reduced motion: respected by skeletons, images and sheets.
- Not done: a manual TalkBack/VoiceOver walkthrough.

## Known gaps
See "Next" in `UI_UX_IMPLEMENTATION_PLAN.md`: iOS pass, the screens verified only by typecheck, small-screen and large-font passes on deep screens, and a screen-reader walkthrough.

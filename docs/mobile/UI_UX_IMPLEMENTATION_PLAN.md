# UI/UX Implementation Plan

Branch: `feat/mobile-app`. Status as of 2026-12-18.

## Done in this phase
1. **Tokens** (`@lp/brand`): palette, light/dark semantic colours, typography, spacing/radii/elevation, motion, accessibility constants, brand images (copies of website imagery; website files untouched). Contrast test added.
2. **Component library** (`@lp/ui-native`): 20+ new or rewritten components (see COMPONENT_LIBRARY.md), ThemeProvider, haptics, dev-only catalogue.
3. **Consumer screens**: all routes restyled; Home, Welcome and Vendor redesigned around the Band; destructive flows moved to sheets; pinned primary actions; toasts; skeletons; offline banner; themed native tabs.
4. **Dependencies added** (approved, SDK-58-matched via `expo install`): expo-font, @expo-google-fonts/cormorant-garamond, @expo-google-fonts/manrope, expo-haptics, expo-image. Nothing else was upgraded.
5. **Unchanged:** the website, API contracts, database schema, auth, Expo SDK pins, and the logo.

## Next (consumer polish)
| Item | Why | Effort |
|---|---|---|
| iOS visual pass in a simulator or device | Not yet rendered on iOS (see QA report) | S |
| Visual checks of register, enquire, review, saved, account screens | Typechecked but not screenshot-verified | S |
| Small-screen (≤360dp) pass | The attempt froze Expo Go; to be redone on a small AVD | S |
| Screen-reader walkthrough (TalkBack, VoiceOver) | Labels audited automatically, not by ear | M |
| Shared-element / hero transitions vendor card → vendor | Nice-to-have; the native stack slide is used today | M |
| Vendor cover images | Test vendors have none, so the monogram band shows; real vendors should upload covers | Content |

## Partner (vendor) app — design only, gated by M4
The partner app is **not scaffolded**, and no partner screens are in navigation. Building it requires M4 approval. Prepared:
- Reusable components: `MetricCard` (shows "—" for missing data, never fictional numbers), `MonthCalendar` with booked/blocked marks, `StatusTimeline`, `Tabs`, `ListRow`, `BottomSheet`, `Badge`.

Proposed information architecture, using the same tokens and Band:
1. **Today:** new enquiries (count from API), quotations awaiting reply, next booking. MetricCards are bound only to real API fields.
2. **Enquiries:** tabbed New / Quoted / Won / Lost; detail with a "Send quotation" composer (item lines, discount, tax, validity).
3. **Calendar:** month view with booked and blocked dates; tap to block or unblock.
4. **Inbox:** shared chat component.
5. **Profile and portfolio:** services, prices, cover and portfolio images (uses expo-image upload once the API exists).

Open questions for M4: vendor API endpoints for availability and analytics (currently absent: no metrics will be shown until they exist), and image upload storage.

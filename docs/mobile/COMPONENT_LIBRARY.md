# Component Library

Shared components live in `packages/ui-native/src` (exported from `@lp/ui-native`). App-specific compositions live in `apps/consumer/src/shared/ui`. A live catalogue with sample data is at the dev-only route `/dev/components` (Profile → Development only → Component library). It is guarded by `Stack.Protected guard={__DEV__}`, so it is absent from production builds.

## Brief name → implementation

The brief's `App*` names map to the existing, shorter names. They were kept rather than renamed, to avoid churn across the screens.

| Brief | Component | File | Notes |
|---|---|---|---|
| AppScreen | `Screen` | Screen.tsx | Safe area, scroll, `bleed`, pinned `footer` (clears the home indicator), themed pull-to-refresh, 640 max width |
| AppText | `AppText` | AppText.tsx | Variants from typography; tones incl. onBand/accent/status; `maxScale` |
| AppButton | `Button` | Button.tsx | primary / secondary / ghost / danger / onBand / onBandSecondary; `loading`, `icon`, `size` md/lg; light haptic on primary |
| AppIconButton | `IconButton` | IconButton.tsx | plain / tonal / onBand / onImage; required `label`; optional badge |
| AppInput | `TextField` | TextField.tsx | Label (tappable), Optional marker, hint, focus/error/disabled |
| AppSearchBar | `SearchBar` | SearchBar.tsx | Pill; can act as a button (`onPressAsButton`) |
| AppHeader | `useHeaderOptions()` + `PageHeader` | headerOptions.ts, SectionHeader.tsx | Native stack header themed; tab pages use PageHeader |
| AppCard | `Card` | Card.tsx | outlined / sunken / flat |
| AppBottomSheet | `BottomSheet` | BottomSheet.tsx | Slide-in, drag handle to dismiss, scrim, footer, safe area, reduced motion |
| AppModal | `Dialog` | Dialog.tsx | Centred confirm dialog |
| AppAvatar | `Avatar` | Avatar.tsx | Image or initials monogram |
| AppBadge | `Badge` | Badge.tsx | accent / neutral / success / warning / danger, text always present |
| AppChip | `Chip`, `ChipGroup` | ChipGroup.tsx | Single/multi select, scrolling row, check on selected, 44pt |
| AppTabs | `Tabs` | Tabs.tsx | Underline tabs with counts, `tablist` role |
| AppDivider | `Divider` | Divider.tsx | |
| AppSkeleton | `Skeleton`, `SkeletonList` | Skeleton.tsx | Reanimated pulse; static with reduced motion |
| AppToast | `ToastProvider`, `useToast` | Toast.tsx | Announced to screen readers; haptic by tone |
| AppImage | `AppImage` | AppImage.tsx | expo-image, memory-disk cache, fade (off with reduced motion) |
| EmptyState / ErrorState | `EmptyState`, `ErrorState` | | Icon, sentence, one action |
| OfflineBanner | `OfflineBanner` | OfflineBanner.tsx | Driven by `shared/connectivity.ts` |
| FormError | `FormError` | Notice.tsx | Also `Notice` (info/success/warning/error with title) |
| VendorCard, EventCard, BookingCard, QuotationCard | same | apps/consumer/src/shared/ui/cards.tsx | App-specific: depend on API types |
| StatusTimeline | `StatusTimeline` | StatusTimeline.tsx | done / current / upcoming steps with optional timestamps |
| MetricCard | `MetricCard` | MetricCard.tsx | For the partner app; `null` renders "—", never a made-up number |
| Calendar | `MonthCalendar`, `DateField` | Calendar.tsx, DateField.tsx | Marks booked/blocked/event; date-only ISO helpers |

## Additional components
- `Band` / `StatusBarScrim`: charcoal brand band (optionally over an image); a scrim behind the status bar once content scrolls under it.
- `Icon`: curated SF Symbols / Material Symbols map (about 37 names) via expo-symbols. No emoji icons.
- `ListRow`: icon, title, description, chevron, destructive tone.
- `Stars`: read-only rating.
- `Checkbox`: labelled, 48pt target.
- `SectionHeader`, `TextLink`, `LoadingState`.
- `haptics`: selection / light / success / warning / error; failures ignored; no-op on web.
- `ThemeProvider`, `useTheme`, `createStyles`: tokens per colour scheme with cached styles.

## Rules
1. Screens import tokens via `useTheme()` / `createStyles`. No hex values and no font names in screens.
2. Every pressable control has an accessible name and a 48pt target (hitSlop allowed).
3. One primary button per screen; destructive actions use `danger` and confirm in a sheet or dialog.
4. Money uses the `amount`/`amountLarge` variants.
5. Sample data appears only in `/dev/components`, labelled as sample.

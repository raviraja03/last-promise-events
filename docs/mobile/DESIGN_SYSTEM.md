# LAST PROMISE — Mobile Design System

Direction: **Quiet Luxury × Global Indian Fusion.** Calm ivory pages, charcoal "bands" that carry the logo and photography, one restrained accent, serif display type for emotion and a clean sans for everything that has to be read quickly.

Source of truth: `packages/brand/src/*` (tokens) and `packages/ui-native/src/*` (components). Screens never use raw hex values or font names.

## 1. Colour

### Palette (`palette` in `packages/brand/src/colors.ts`)

| Token | Hex | Use |
|---|---|---|
| ivory (Pearl Ivory) | #F8F5EF | Light page background |
| linen | #FFFDF9 | Raised surfaces (cards, inputs) |
| sandstone | #E8DED0 | Hairline borders, tonal fills |
| ink (Ink Charcoal) | #242523 | Primary text, primary buttons |
| espresso / band | #080808 | Logo band, hero, splash — the logo only exists on dark |
| gilt | #D6AD60 | The website's gold; accent on dark only |
| champagne (Antique Champagne) | #B69A70 | Decorative accent (stars, rules) — never small text |
| terracotta (Terracotta Rose) | #B77A69 | Decorative only |
| sage (Sage Olive) | #77816E | Decorative only |
| champagneText | #7A6040 | Accent **text** on ivory (5.4:1) |
| terracottaText | #8E5646 | Text-safe terracotta |
| sageText | #56604D | Success text (6.1:1) |

The proposed brief accents fail AA as text on ivory (champagne 2.5:1, terracotta 3.2:1, sage 3.7:1). They are kept as **decorative** tokens (`accentDecor`) and paired with darker text shades. This is enforced by `tests/brand-contrast.test.ts`.

### Semantic theme tokens (`ThemeColors`)

`background, surface, surfaceSunken, band, text, textMuted, textOnBand, textOnBandMuted, accent, accentDecor, accentOnBand, primary, primaryPressed, onPrimary, border, borderStrong, focus, success, successSurface, warning, warningSurface, danger, dangerSurface, scrim, skeleton, chrome, chromeIndicator`

- **Light** (`lightColors`): ivory background, ink primary button with ivory label, accent #7A6040.
- **Dark** (`darkColors`): #1B1B1A background, gilt primary button with charcoal label.
- The theme follows the device setting (`app.json` → `userInterfaceStyle: "automatic"`).

### Contrast rules (tested)
- Body/muted text ≥ 4.5:1 on background and surface, in both themes.
- Status text ≥ 4.5:1 on its tinted surface (`successSurface`, etc.).
- `onPrimary` on `primary`, text on band, and `borderStrong`/`focus` (≥ 3:1 non-text) are checked.

## 2. Typography (`typography.ts`)

Cormorant Garamond (display) + Manrope (UI), loaded with `expo-font` via `@expo-google-fonts/*`. Each weight is its own family on native.

| Variant | Font | Size/line | Use |
|---|---|---|---|
| display | Cormorant 500 | 40/44 | Hero statements |
| title | Cormorant 500 | 32/36 | Page titles |
| headline | Cormorant 500 | 24/28 | Section titles |
| heading | Manrope 600 | 16/22 | Card titles, list titles |
| body / bodyStrong | Manrope 400/600 | 15/23 | Reading text |
| bodySmall | Manrope 400 | 13/19 | Secondary lines |
| caption | Manrope 500 | 12/16 | Field labels, metadata |
| label | Manrope 600 | 14/18 | Buttons |
| eyebrow | Manrope 600, uppercase, +1.8 tracking | 11 | One per section, above a headline |
| amount / amountLarge | Manrope 600, tabular figures | 15 / 28 | Money |

Money uses Manrope tabular figures, not the serif: Cormorant's old-style numerals made ₹2,77,300 hard to scan (seen on device). Each variant may set `maxScale` so Dynamic Type grows text without breaking layouts.

## 3. Space, shape, elevation (`layout.ts`)

- **Spacing:** xxs 2 · xs 4 · sm 8 · md 16 · lg 24 · xl 32 · xxl 48 · xxxl 64 · gutter 20.
- **Radii:** sm 4 · md 8 (cards, inputs, buttons) · lg 16 (sheets, image tiles) · full (pills, avatars).
- **Borders:** hairline, 1, strong 1.5, focus 2.
- **Elevation:** none / raised / overlay. Mostly flat; shadow only for sheets and floating buttons.
- **Layout:** content max width 640, readable text max 560, hero min height 360.
- **Icons:** 16 / 20 / 24 / 32.
- **Opacity:** disabled 0.4, pressed 0.82, image scrim 0.55–0.6.

## 4. Motion (`motion.ts`)

- **Durations:** instant 100 · fast 180 · base 260 · slow 420.
- **Easing:** standard ease-out for entrances; spring for sheets (`springs.sheet`).
- **Reduced motion:** honoured by Skeleton (static), AppImage (no fade) and BottomSheet (no slide).

## 5. Accessibility (`accessibility.ts`)

- Minimum touch target 48. Chips are 44 visible with a hitSlop of 48.
- Every icon-only control needs a label; `IconButton` makes `label` required.
- Field labels are tappable and focus the input. Screen readers get the label from the input itself.
- Status is never colour-only: badges carry words and the timeline carries a text state.

## 6. Signature patterns

- **Band:** a charcoal block, optionally over photography with an even 0.6 scrim, holding the logo and a display line. Used for Home, Welcome and the vendor hero.
- **One eyebrow per section,** then a Cormorant headline. Not on every card.
- **Pinned footer action:** the next step (Request a quotation, Accept, Message vendor) sits at the bottom, above the home indicator.
- **Status as a journey:** `StatusTimeline` shows enquiry → reply → quotation → confirmation → booked.

/** Spacing scale (points, 4-based). `gutter` is the horizontal screen padding. */
export const spacing = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
  xxxl: 64,
  gutter: 20,
} as const;

/**
 * Corner radii. Restrained on purpose: controls are nearly square like the website's buttons,
 * cards and images are softly rounded, only sheets and pills are large.
 */
export const radii = {
  none: 0,
  sm: 4, // buttons, inputs
  md: 8, // cards, images
  lg: 16, // bottom sheets, dialogs
  full: 9999, // chips, avatars, badges
} as const;

export const borders = {
  hairline: 0.5,
  width: 1,
  strong: 1.5,
  focus: 2,
} as const;

/**
 * Elevation (CSS box-shadow strings; React Native 0.76+ and the web accept them). Used sparingly:
 * most surfaces are separated by tone and hairlines, not shadows.
 */
export const elevation = {
  none: 'none',
  /** Floating controls on imagery, toasts. */
  raised: '0 1px 2px rgba(8, 8, 8, 0.06), 0 8px 24px rgba(8, 8, 8, 0.08)',
  /** Bottom sheets and dialogs. */
  overlay: '0 -4px 32px rgba(8, 8, 8, 0.16)',
} as const;

/** @deprecated use `elevation`. Kept for code written before the M1 design system. */
export const shadows = { none: elevation.none, raised: elevation.raised } as const;

export const iconSizes = {
  sm: 16,
  md: 20,
  lg: 24,
  xl: 32,
} as const;

export const opacity = {
  disabled: 0.4,
  pressed: 0.82,
  /** Darkening over photography so text on it stays AA. */
  imageScrim: 0.55,
} as const;

/** Content widths that keep text and controls readable on tablets and large phones. */
export const layout = {
  maxContentWidth: 640,
  maxTextWidth: 560,
  /** Height of the brand hero band (before safe-area inset). */
  heroMinHeight: 360,
} as const;

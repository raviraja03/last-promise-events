/** Spacing scale (points). `page` is the horizontal screen padding. */
export const spacing = {
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
  page: 28,
} as const;

export const radii = {
  /** Buttons, inputs, cards. */
  sm: 4,
  /** Fully rounded (pills, circular marks); the web uses `rounded-full` the same way. */
  full: 9999,
} as const;

export const borders = {
  width: 1,
} as const;

/**
 * Elevation. Values are CSS box-shadow strings, which React Native (0.76+) and the web both accept.
 * `raised` is the website's card shadow (`shadow-[0_18px_70px_rgba(37,35,34,0.08)]`).
 */
export const shadows = {
  none: 'none',
  raised: '0 18px 70px rgba(37, 35, 34, 0.08)',
} as const;

/** Content widths that keep text and buttons readable on tablets. */
export const layout = {
  maxContentWidth: 360,
  maxTextWidth: 340,
} as const;

/**
 * Type scale. Sizes, weights and tracking are the values already used by the mobile screens
 * (Welcome, Empty, Error and Loading states).
 *
 * Font families: the website uses Outfit (headings) and Manrope (body) via next/font. The apps
 * currently use the platform system font; bundling the brand fonts needs `expo-font`, which is not
 * installed. Until then `fontFamily` is left to the platform.
 */
export const fontFamilies = {
  heading: 'Outfit',
  body: 'Manrope',
} as const;

export const fontWeights = {
  light: '300',
  regular: '400',
  medium: '500',
  semibold: '600',
} as const;

export const typography = {
  /** Small uppercase label above titles ("LAST PROMISE", "EVENT EXPERIENCES"). */
  eyebrow: { fontSize: 10, fontWeight: fontWeights.semibold, letterSpacing: 2.2 },
  /** Hero headline on the Welcome screen. */
  display: { fontSize: 36, fontWeight: fontWeights.light, letterSpacing: -0.8, lineHeight: 44 },
  title: { fontSize: 22, fontWeight: fontWeights.medium },
  heading: { fontSize: 20, fontWeight: fontWeights.medium },
  body: { fontSize: 15, lineHeight: 24 },
  bodySmall: { fontSize: 14, lineHeight: 22 },
  caption: { fontSize: 14 },
  /** Button and link labels. */
  label: { fontSize: 14, fontWeight: fontWeights.semibold },
} as const;

export type TypographyVariant = keyof typeof typography;

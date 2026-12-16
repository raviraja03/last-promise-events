/**
 * Brand palette, taken from the website (`src/app/globals.css`, admin and form styles) and the
 * Day 1 mobile tokens. Do not add colours here without a design decision: new UI should be built
 * from these values.
 */
export const palette = {
  ivory: '#F8F5EF', // web --ivory; primary text on dark
  champagne: '#D6AD60', // web --champagne / --gold; accent
  bronze: '#9B773F', // web eyebrow text on light backgrounds
  taupe: '#89705A', // web --taupe
  stone: '#C5BFB5', // mobile secondary text on dark
  espresso: '#252322', // mobile background, web admin text
  charcoal: '#080808', // web --charcoal
  white: '#FFFFFF',
} as const;

/** Semantic colours for the dark mobile theme used by both apps. */
export const colors = {
  background: palette.espresso,
  text: palette.ivory,
  muted: palette.stone,
  accent: palette.champagne,
  onAccent: palette.espresso,
  border: palette.champagne,
} as const;

export type ColorToken = keyof typeof colors;

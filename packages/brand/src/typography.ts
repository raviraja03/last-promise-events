/**
 * Type system.
 * - Display (editorial): Cormorant Garamond, only at 22pt and above (hero lines, page titles,
 *   vendor names, section titles). Never for dense or operational information.
 * - Interface: Manrope, the website's body font, for everything else.
 * Font files are loaded by the app (`@expo-google-fonts/*`); the names below are the keys they
 * register. Each weight is its own family so Android renders the right face.
 * OS font scaling stays on. `maxScale` caps growth for large display lines so they wrap instead of
 * overflowing; body text is uncapped.
 */
export const fontFamilies = {
  display: 'CormorantGaramond_500Medium',
  displayItalic: 'CormorantGaramond_500Medium_Italic',
  regular: 'Manrope_400Regular',
  medium: 'Manrope_500Medium',
  semibold: 'Manrope_600SemiBold',
  bold: 'Manrope_700Bold',
} as const;

/** Weights as numbers for platforms that synthesise from a single family (web). */
export const fontWeights = {
  regular: '400',
  medium: '500',
  semibold: '600',
  bold: '700',
} as const;

type Variant = {
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
  letterSpacing?: number;
  textTransform?: 'uppercase';
  fontVariant?: 'tabular-nums'[];
  maxScale?: number;
};

export const typography = {
  /** Hero statement on brand bands. */
  display: { fontFamily: fontFamilies.display, fontSize: 40, lineHeight: 44, letterSpacing: -0.4, maxScale: 1.3 },
  /** Page title at the top of a tab or detail page. */
  title: { fontFamily: fontFamilies.display, fontSize: 32, lineHeight: 36, letterSpacing: -0.2, maxScale: 1.4 },
  /** Section title. */
  headline: { fontFamily: fontFamilies.display, fontSize: 24, lineHeight: 28, maxScale: 1.5 },
  /** Card and list-item title. */
  heading: { fontFamily: fontFamilies.semibold, fontSize: 16, lineHeight: 22 },
  body: { fontFamily: fontFamilies.regular, fontSize: 15, lineHeight: 23 },
  bodyStrong: { fontFamily: fontFamilies.semibold, fontSize: 15, lineHeight: 23 },
  bodySmall: { fontFamily: fontFamilies.regular, fontSize: 13, lineHeight: 19 },
  caption: { fontFamily: fontFamilies.medium, fontSize: 12, lineHeight: 16 },
  /** Buttons, links, chips. */
  label: { fontFamily: fontFamilies.semibold, fontSize: 14, lineHeight: 18, letterSpacing: 0.2 },
  /** Small uppercase label above titles. */
  eyebrow: { fontFamily: fontFamilies.semibold, fontSize: 11, lineHeight: 14, letterSpacing: 1.8, textTransform: 'uppercase' },
  /** Prices and totals: tabular figures so columns align. */
  amount: { fontFamily: fontFamilies.semibold, fontSize: 15, lineHeight: 20, fontVariant: ['tabular-nums'] },
  /** Headline totals. Manrope, not the display serif: its lining figures read better for money. */
  amountLarge: { fontFamily: fontFamilies.semibold, fontSize: 28, lineHeight: 34, letterSpacing: -0.3, fontVariant: ['tabular-nums'], maxScale: 1.4 },
} as const satisfies Record<string, Variant>;

export type TypographyVariant = keyof typeof typography;

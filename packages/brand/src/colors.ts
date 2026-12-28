/**
 * Colour tokens. Self-contained (no imports) so the contrast test can load it directly.
 *
 * Direction (approved 2026-12-18): "Quiet Luxury × Global Indian Fusion". Pearl Ivory content
 * surfaces like the website, with Ink Charcoal bands that carry the logo (the final logo only
 * exists for dark backgrounds). Dark mode follows the OS and uses the same semantic names.
 *
 * Rule: decorative accents (champagne, terracotta, sage) are for fills, rules and marks. Text and
 * icons that carry meaning use the `*Text` shades, which meet WCAG AA (4.5:1) on their surface.
 * `tests/brand-contrast.test.ts` enforces this.
 */
export const palette = {
  // Brand neutrals
  ivory: '#F8F5EF', // Pearl Ivory: website --ivory, light background
  sandstone: '#E8DED0', // Sandstone: sunken surfaces, dividers on ivory
  linen: '#FFFDF9', // raised card surface on ivory
  ink: '#242523', // Ink Charcoal: light-theme text, dark-theme background
  charcoal: '#080808', // website --charcoal: brand bands, navigation bar on the website
  espresso: '#252322', // previous mobile background (kept for reference)
  graphite: '#2F302D', // dark-theme raised surface
  stone: '#C5BFB5', // secondary text on dark
  ash: '#6B6862', // secondary text on light
  white: '#FFFFFF',

  // Accents (decorative). Gilt is the logo/website gold; Antique Champagne its quieter partner.
  gilt: '#D6AD60', // website --champagne; logo gold is ≈ #E4B864
  champagne: '#B69A70', // Antique Champagne
  terracotta: '#B77A69', // Terracotta Rose
  sage: '#77816E', // Sage Olive

  // Accessible text shades of the accents, for use on light surfaces
  champagneText: '#7A6040', // 5.4:1 on ivory
  terracottaText: '#8E5646', // 5.4:1 on ivory
  sageText: '#56604D', // 6.1:1 on ivory

  // Legacy names still referenced by older code paths
  taupe: '#89705A',
  bronze: '#9B773F',
} as const;

export type ColorScheme = 'light' | 'dark';

/** Semantic colours. Both themes have exactly these keys. */
export type ThemeColors = {
  /** Screen background. */
  background: string;
  /** Cards, sheets and list rows on the background. */
  surface: string;
  /** Inputs, skeletons, selected rows: slightly recessed from the background. */
  surfaceSunken: string;
  /** Brand band (hero, welcome): always charcoal, carries the logo. */
  band: string;
  /** Primary text. */
  text: string;
  /** Secondary text (meta, captions, hints). AA on background and surface. */
  textMuted: string;
  /** Text on a brand band. */
  textOnBand: string;
  textOnBandMuted: string;
  /** Accent for links, eyebrows and selected states. AA as text. */
  accent: string;
  /** Decorative accent: rules, star marks, progress, focus rings. Not for body text. */
  accentDecor: string;
  /** Accent on a brand band (gilt). */
  accentOnBand: string;
  /** Primary action fill and its label. */
  primary: string;
  primaryPressed: string;
  onPrimary: string;
  /** Hairline dividers and card outlines (decorative). */
  border: string;
  /** Input outlines and control boundaries (3:1 non-text contrast). */
  borderStrong: string;
  /** Keyboard / accessibility focus ring. */
  focus: string;
  success: string;
  successSurface: string;
  warning: string;
  warningSurface: string;
  danger: string;
  dangerSurface: string;
  /** Modal and sheet scrim. */
  scrim: string;
  skeleton: string;
  /** Tab bar and header chrome. */
  chrome: string;
  chromeIndicator: string;
};

export const lightColors: ThemeColors = {
  background: palette.ivory,
  surface: palette.linen,
  surfaceSunken: '#F1ECE3',
  band: palette.charcoal,
  text: palette.ink,
  textMuted: palette.ash,
  textOnBand: palette.ivory,
  textOnBandMuted: palette.stone,
  accent: palette.champagneText,
  accentDecor: palette.champagne,
  accentOnBand: palette.gilt,
  primary: palette.ink,
  primaryPressed: '#3A3B38',
  onPrimary: palette.ivory,
  border: palette.sandstone,
  borderStrong: '#8F877B',
  focus: palette.champagneText,
  success: palette.sageText,
  successSurface: '#E9ECE4',
  warning: '#7D5A16',
  warningSurface: '#F6EBD3',
  danger: '#9A3F2E',
  dangerSurface: '#F6E5E0',
  scrim: 'rgba(8, 8, 8, 0.45)',
  skeleton: '#ECE5DA',
  chrome: palette.ivory,
  chromeIndicator: palette.sandstone,
};

export const darkColors: ThemeColors = {
  background: '#1B1B1A',
  surface: '#252523',
  surfaceSunken: '#151514',
  band: palette.charcoal,
  text: palette.ivory,
  textMuted: palette.stone,
  textOnBand: palette.ivory,
  textOnBandMuted: palette.stone,
  accent: palette.gilt,
  accentDecor: palette.champagne,
  accentOnBand: palette.gilt,
  primary: palette.gilt,
  primaryPressed: '#E4BF7A',
  onPrimary: palette.charcoal,
  border: '#353532',
  borderStrong: '#8A857D',
  focus: palette.gilt,
  success: '#A9B89C',
  successSurface: '#262B22',
  warning: '#E2C07E',
  warningSurface: '#332A18',
  danger: '#F0A898',
  dangerSurface: '#3A231E',
  scrim: 'rgba(0, 0, 0, 0.6)',
  skeleton: '#2C2C2A',
  chrome: '#141413',
  chromeIndicator: 'rgba(214, 173, 96, 0.18)',
};

export const themeColors: Record<ColorScheme, ThemeColors> = { light: lightColors, dark: darkColors };

/** WCAG 2.x contrast ratio between two #RRGGBB colours. */
export function contrastRatio(a: string, b: string) {
  const luminance = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
  };
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

export { accessibility } from './accessibility';
export { contrastRatio, darkColors, lightColors, palette, themeColors, type ColorScheme, type ThemeColors } from './colors';
export { borders, elevation, iconSizes, layout, opacity, radii, shadows, spacing } from './layout';
export { durations, easings, springs } from './motion';
export { fontFamilies, fontWeights, typography, type TypographyVariant } from './typography';

/** Brand photography (from the website's service imagery), bundled for the apps. */
export const brandImages = {
  hero: require('../assets/images/hero.jpg'),
  wedding: require('../assets/images/wedding.jpg'),
  corporate: require('../assets/images/corporate.jpg'),
  private: require('../assets/images/private.jpg'),
  digital: require('../assets/images/digital.jpg'),
} as const;

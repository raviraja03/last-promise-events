import { createContext, useContext, useMemo, type PropsWithChildren } from 'react';
import { StyleSheet, useColorScheme, type ImageStyle, type TextStyle, type ViewStyle } from 'react-native';

import {
  borders, elevation, iconSizes, layout, opacity, radii, spacing, themeColors, typography,
  type ColorScheme, type ThemeColors,
} from '@lp/brand';

export type Theme = {
  scheme: ColorScheme;
  colors: ThemeColors;
  typography: typeof typography;
  spacing: typeof spacing;
  radii: typeof radii;
  borders: typeof borders;
  elevation: typeof elevation;
  iconSizes: typeof iconSizes;
  opacity: typeof opacity;
  layout: typeof layout;
};

const build = (scheme: ColorScheme): Theme => ({
  scheme, colors: themeColors[scheme], typography, spacing, radii, borders, elevation, iconSizes, opacity, layout,
});

export const themes: Record<ColorScheme, Theme> = { light: build('light'), dark: build('dark') };

const ThemeContext = createContext<Theme>(themes.light);

/** Provides the light or dark theme. Follows the OS setting unless `scheme` is given. */
export function ThemeProvider({ scheme, children }: PropsWithChildren<{ scheme?: ColorScheme }>) {
  const system = useColorScheme();
  const resolved: ColorScheme = scheme ?? (system === 'dark' ? 'dark' : 'light');
  const value = useMemo(() => themes[resolved], [resolved]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export const useTheme = () => useContext(ThemeContext);

/**
 * Theme-aware StyleSheet. Styles are created once per colour scheme and cached, so components
 * don't rebuild style objects on every render.
 *
 *   const useStyles = createStyles((t) => ({ card: { backgroundColor: t.colors.surface } }));
 *   const styles = useStyles();
 */
type NamedStyles<T> = { [K in keyof T]: ViewStyle | TextStyle | ImageStyle };

export function createStyles<T extends NamedStyles<T>>(factory: (theme: Theme) => T) {
  const cache = new Map<ColorScheme, T>();
  return function useStyles(): T {
    const theme = useTheme();
    let styles = cache.get(theme.scheme);
    if (!styles) {
      styles = StyleSheet.create(factory(theme));
      cache.set(theme.scheme, styles);
    }
    return styles;
  };
}

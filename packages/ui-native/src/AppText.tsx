import { Text, type TextProps } from 'react-native';

import { typography, type ThemeColors, type TypographyVariant } from '@lp/brand';

import { useTheme } from './theme';

export type TextTone = 'text' | 'muted' | 'accent' | 'onPrimary' | 'onBand' | 'onBandMuted' | 'accentOnBand' | 'onBandText' | 'success' | 'warning' | 'danger'
  /** @deprecated use `onPrimary`. */
  | 'onAccent';

const TONES: Record<TextTone, keyof ThemeColors> = {
  text: 'text', muted: 'textMuted', accent: 'accent', onPrimary: 'onPrimary', onAccent: 'onPrimary',
  onBand: 'textOnBand', onBandMuted: 'textOnBandMuted', accentOnBand: 'accentOnBand',
  /** Label on a gilt fill on a band (charcoal). */
  onBandText: 'band',
  success: 'success', warning: 'warning', danger: 'danger',
};

export type AppTextProps = TextProps & {
  variant?: TypographyVariant;
  tone?: TextTone;
  align?: 'left' | 'center' | 'right';
};

/**
 * Text in a brand type variant and semantic tone. OS font scaling stays on; display variants cap
 * their growth (`maxScale`) and wrap.
 */
export function AppText({ variant = 'body', tone = 'text', align, style, ...props }: AppTextProps) {
  const { colors } = useTheme();
  const { maxScale, ...type } = typography[variant] as (typeof typography)[TypographyVariant] & { maxScale?: number };
  return (
    <Text
      maxFontSizeMultiplier={maxScale}
      {...props}
      style={[type, { color: colors[TONES[tone]] }, align ? { textAlign: align } : null, style]}
    />
  );
}

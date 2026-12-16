import { Text, type TextProps } from 'react-native';

import { colors, typography, type TypographyVariant } from '@lp/brand';

export type TextTone = 'text' | 'muted' | 'accent' | 'onAccent';

export type AppTextProps = TextProps & {
  variant?: TypographyVariant;
  tone?: TextTone;
};

/** Text with a brand type-scale variant and colour tone. OS font scaling stays enabled. */
export function AppText({ variant = 'body', tone = 'text', style, ...props }: AppTextProps) {
  return <Text {...props} style={[typography[variant], { color: colors[tone] }, style]} />;
}

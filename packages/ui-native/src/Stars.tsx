import { Text, View } from 'react-native';

import { useTheme } from './theme';

/**
 * Star rating display (read-only). Uses the ★ glyph so filled and empty stars look the same on
 * iOS and Android; the rating is announced in words.
 */
export function Stars({ rating, size = 14, label }: { rating: number; size?: number; label?: string }) {
  const { colors } = useTheme();
  const rounded = Math.round(rating);
  return (
    <View accessibilityLabel={label ?? `${rating} out of 5 stars`} accessible style={{ flexDirection: 'row', gap: 1 }}>
      {Array.from({ length: 5 }, (_, i) => (
        <Text importantForAccessibility="no" key={i} maxFontSizeMultiplier={1.5} style={{ color: i < rounded ? colors.accentDecor : colors.border, fontSize: size, lineHeight: size + 4 }}>★</Text>
      ))}
    </View>
  );
}

import type { PropsWithChildren } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { borders, radii, spacing } from '@lp/brand';

export type CardProps = PropsWithChildren<{
  onPress?: () => void;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}>;

/** Outlined surface. Pressable when `onPress` is given. */
export function Card({ children, onPress, accessibilityLabel, style }: CardProps) {
  if (!onPress) return <View style={[styles.card, style]}>{children}</View>;
  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.pressed, style]}
    >
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: 'rgba(248, 245, 239, 0.04)',
    borderColor: 'rgba(214, 173, 96, 0.28)',
    borderRadius: radii.sm,
    borderWidth: borders.width,
    gap: spacing.sm,
    padding: spacing.md,
    width: '100%',
  },
  pressed: {
    backgroundColor: 'rgba(214, 173, 96, 0.1)',
  },
});

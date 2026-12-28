import type { PropsWithChildren } from 'react';
import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native';

import { createStyles } from './theme';

export type CardProps = PropsWithChildren<{
  onPress?: () => void;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  /** `outlined` (default): surface with hairline. `sunken`: tonal, no outline. `flat`: no padding chrome, for media cards. */
  variant?: 'outlined' | 'sunken' | 'flat';
  style?: StyleProp<ViewStyle>;
}>;

/** Content surface. Pressable (button role) when `onPress` is given. */
export function Card({ children, onPress, accessibilityLabel, accessibilityHint, variant = 'outlined', style }: CardProps) {
  const styles = useStyles();
  const base = [styles.card, styles[variant]];
  if (!onPress) return <View style={[...base, style]}>{children}</View>;
  return (
    <Pressable
      accessibilityHint={accessibilityHint}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [...base, pressed && styles.pressed, style]}
    >
      {children}
    </Pressable>
  );
}

const useStyles = createStyles((t) => ({
  card: { borderRadius: t.radii.md, gap: t.spacing.sm, overflow: 'hidden', width: '100%' },
  outlined: { backgroundColor: t.colors.surface, borderColor: t.colors.border, borderWidth: t.borders.width, padding: t.spacing.md },
  sunken: { backgroundColor: t.colors.surfaceSunken, padding: t.spacing.md },
  flat: { gap: t.spacing.sm },
  pressed: { opacity: t.opacity.pressed },
}));

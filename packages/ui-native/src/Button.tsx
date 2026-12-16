import { Pressable, StyleSheet, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';

import { accessibility, borders, colors, layout, radii, spacing } from '@lp/brand';

import { AppText } from './AppText';

export type ButtonVariant = 'primary' | 'secondary';

export type ButtonProps = Omit<PressableProps, 'style' | 'children'> & {
  label: string;
  variant?: ButtonVariant;
  /** Stretch to the content width (capped at `layout.maxContentWidth`). Defaults to true. */
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
};

/**
 * Primary (filled champagne) and secondary (champagne outline) actions.
 * Works as an expo-router `<Link asChild>` child: extra props such as `onPress` and
 * `accessibilityRole="link"` are forwarded to the Pressable.
 */
export function Button({ label, variant = 'primary', fullWidth = true, style, accessibilityRole = 'button', ...props }: ButtonProps) {
  return (
    <Pressable
      {...props}
      accessibilityRole={accessibilityRole}
      style={[styles.base, fullWidth ? styles.fullWidth : styles.compact, variant === 'primary' ? styles.primary : styles.secondary, style]}
    >
      <AppText tone={variant === 'primary' ? 'onAccent' : 'accent'} variant="label">{label}</AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    alignItems: 'center',
    borderRadius: radii.sm,
    justifyContent: 'center',
    minHeight: accessibility.minTouchTarget,
  },
  fullWidth: {
    maxWidth: layout.maxContentWidth,
    width: '100%',
  },
  compact: {
    paddingHorizontal: spacing.lg,
  },
  primary: {
    backgroundColor: colors.accent,
  },
  secondary: {
    borderColor: colors.border,
    borderWidth: borders.width,
  },
});

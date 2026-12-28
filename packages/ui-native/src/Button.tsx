import { ActivityIndicator, Pressable, View, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';

import { accessibility } from '@lp/brand';

import { AppText, type TextTone } from './AppText';
import { haptics } from './haptics';
import { Icon, type IconName } from './Icon';
import { createStyles, useTheme } from './theme';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'onBand' | 'onBandSecondary';

export type ButtonProps = Omit<PressableProps, 'style' | 'children'> & {
  label: string;
  variant?: ButtonVariant;
  /** Stretch to the container width (capped at `layout.maxContentWidth`). Defaults to true. */
  fullWidth?: boolean;
  loading?: boolean;
  icon?: IconName;
  size?: 'md' | 'lg';
  style?: StyleProp<ViewStyle>;
};

/**
 * Actions. One `primary` per screen area; `secondary` (outline) for alternatives; `ghost` for
 * low-emphasis; `danger` for destructive confirmation; `onBand` / `onBandSecondary` on charcoal
 * brand bands.
 * Works as an expo-router `<Link asChild>` child (onPress and accessibilityRole are forwarded).
 */
export function Button({ label, variant = 'primary', fullWidth = true, loading, icon, size = 'md', disabled, style, onPress, accessibilityRole = 'button', ...props }: ButtonProps) {
  const styles = useStyles();
  const { colors } = useTheme();
  const tone: TextTone = TONE[variant];
  const fg = { primary: colors.onPrimary, onBand: colors.band, onBandSecondary: colors.textOnBand, danger: colors.danger, secondary: colors.text, ghost: colors.text }[variant];
  const inactive = disabled || loading;
  return (
    <Pressable
      {...props}
      accessibilityLabel={props.accessibilityLabel ?? label}
      accessibilityRole={accessibilityRole}
      accessibilityState={{ disabled: Boolean(inactive), busy: Boolean(loading) }}
      disabled={inactive}
      onPress={(e) => { if (variant === 'primary' || variant === 'onBand') haptics.light(); onPress?.(e); }}
      style={({ pressed }) => [
        styles.base, size === 'lg' && styles.large, fullWidth ? styles.fullWidth : styles.compact, styles[variant],
        pressed && pressedStyle(styles, variant), inactive && !loading && styles.disabled, style,
      ]}
    >
      <View style={styles.row}>
        {loading ? <ActivityIndicator color={fg} size="small" /> : icon ? <Icon color={fg} name={icon} size="sm" /> : null}
        <AppText numberOfLines={1} tone={tone} variant="label">{label}</AppText>
      </View>
    </Pressable>
  );
}

const TONE: Record<ButtonVariant, TextTone> = { primary: 'onPrimary', onBand: 'onBandText', onBandSecondary: 'onBand', danger: 'danger', secondary: 'text', ghost: 'text' };

const pressedStyle = (styles: ReturnType<typeof useStyles>, variant: ButtonVariant) =>
  variant === 'primary' ? styles.primaryPressed : variant === 'onBand' || variant === 'onBandSecondary' ? styles.onBandPressed : styles.quietPressed;

const useStyles = createStyles((t) => ({
  base: {
    alignItems: 'center',
    borderColor: 'transparent',
    borderRadius: t.radii.sm,
    borderWidth: t.borders.width,
    justifyContent: 'center',
    minHeight: accessibility.minTouchTarget,
    paddingHorizontal: t.spacing.lg,
  },
  large: { minHeight: 56 },
  fullWidth: { alignSelf: 'stretch', maxWidth: t.layout.maxContentWidth, width: '100%' },
  compact: { alignSelf: 'flex-start' },
  row: { alignItems: 'center', flexDirection: 'row', gap: t.spacing.sm },
  primary: { backgroundColor: t.colors.primary },
  primaryPressed: { backgroundColor: t.colors.primaryPressed },
  secondary: { borderColor: t.colors.borderStrong },
  ghost: { paddingHorizontal: t.spacing.md },
  danger: { borderColor: t.colors.danger },
  onBand: { backgroundColor: t.colors.accentOnBand },
  onBandSecondary: { borderColor: 'rgba(248, 245, 239, 0.6)' },
  onBandPressed: { opacity: t.opacity.pressed },
  quietPressed: { backgroundColor: t.colors.surfaceSunken },
  disabled: { opacity: t.opacity.disabled },
}));

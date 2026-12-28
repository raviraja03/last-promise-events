import { Pressable, View, type PressableProps } from 'react-native';

import { accessibility } from '@lp/brand';

import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';
import { createStyles, useTheme } from './theme';

export type IconButtonProps = Omit<PressableProps, 'children' | 'style'> & {
  icon: IconName;
  /** Required: icon-only controls must be named for screen readers. */
  label: string;
  variant?: 'plain' | 'tonal' | 'onBand' | 'onImage';
  /** Numeric badge (for example unread notifications). */
  badge?: number;
  color?: string;
};

/** 48pt icon-only control with an accessible name and optional count badge. */
export function IconButton({ icon, label, variant = 'plain', badge, color, ...props }: IconButtonProps) {
  const styles = useStyles();
  const { colors } = useTheme();
  const tint = color ?? (variant === 'onBand' ? colors.textOnBand : variant === 'onImage' ? colors.text : colors.text);
  return (
    <Pressable
      {...props}
      accessibilityLabel={badge ? `${label}, ${badge} new` : label}
      accessibilityRole={props.accessibilityRole ?? 'button'}
      hitSlop={4}
      style={({ pressed }) => [styles.base, styles[variant], pressed && styles.pressed]}
    >
      <Icon color={tint} name={icon} />
      {badge ? (
        <View style={styles.badge}><AppText style={styles.badgeText} tone="onPrimary" variant="caption">{badge > 99 ? '99+' : badge}</AppText></View>
      ) : null}
    </Pressable>
  );
}

const useStyles = createStyles((t) => ({
  base: {
    alignItems: 'center',
    borderRadius: t.radii.full,
    height: accessibility.minTouchTarget,
    justifyContent: 'center',
    width: accessibility.minTouchTarget,
  },
  plain: {},
  tonal: { backgroundColor: t.colors.surfaceSunken },
  onBand: { backgroundColor: 'rgba(248, 245, 239, 0.08)' },
  onImage: { backgroundColor: t.colors.surface, boxShadow: t.elevation.raised },
  pressed: { opacity: t.opacity.pressed },
  badge: {
    alignItems: 'center',
    backgroundColor: t.colors.primary,
    borderColor: t.colors.background,
    borderRadius: t.radii.full,
    borderWidth: 2,
    justifyContent: 'center',
    minWidth: 20,
    paddingHorizontal: 4,
    position: 'absolute',
    right: 4,
    top: 4,
  },
  badgeText: { fontSize: 10, lineHeight: 14 },
}));

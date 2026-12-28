import { useEffect } from 'react';
import { View, type DimensionValue } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { createStyles } from './theme';

/** Placeholder block that gently pulses (static when "reduce motion" is on). */
export function Skeleton({ width = '100%', height = 16, radius }: { width?: DimensionValue; height?: DimensionValue; radius?: number }) {
  const styles = useStyles();
  const reduced = useReducedMotion();
  const opacity = useSharedValue(1);
  useEffect(() => {
    if (!reduced) opacity.value = withRepeat(withTiming(0.45, { duration: 900 }), -1, true);
  }, [opacity, reduced]);
  const animated = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return <Animated.View style={[styles.block, { height, width }, radius !== undefined && { borderRadius: radius }, animated]} />;
}

/** Skeleton for a list of cards, announced once as loading. */
export function SkeletonList({ count = 3, label = 'Loading', media = false }: { count?: number; label?: string; media?: boolean }) {
  const styles = useStyles();
  return (
    <View accessibilityLabel={label} accessibilityRole="progressbar" style={styles.list}>
      {Array.from({ length: count }, (_, i) => (
        <View importantForAccessibility="no-hide-descendants" key={i} style={styles.card}>
          {media ? <Skeleton height={160} radius={8} /> : null}
          <View style={styles.row}>
            <Skeleton height={44} radius={22} width={44} />
            <View style={styles.lines}>
              <Skeleton height={14} width="70%" />
              <Skeleton height={12} width="45%" />
            </View>
          </View>
        </View>
      ))}
    </View>
  );
}

const useStyles = createStyles((t) => ({
  block: { backgroundColor: t.colors.skeleton, borderRadius: t.radii.sm },
  list: { gap: t.spacing.md, width: '100%' },
  card: { backgroundColor: t.colors.surface, borderColor: t.colors.border, borderRadius: t.radii.md, borderWidth: t.borders.width, gap: t.spacing.md, padding: t.spacing.md },
  row: { alignItems: 'center', flexDirection: 'row', gap: t.spacing.md },
  lines: { flex: 1, gap: t.spacing.sm },
}));

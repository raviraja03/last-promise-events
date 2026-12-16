import { StyleSheet, View } from 'react-native';

import { borders, colors, radii, spacing } from '@lp/brand';

import { AppText } from './AppText';

export function EmptyState({ title, description }: { title: string; description: string }) {
  return (
    <View accessibilityRole="summary" style={styles.container}>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.mark}>
        <View style={styles.markDot} />
      </View>
      <AppText accessibilityRole="header" style={styles.center} variant="heading">{title}</AppText>
      <AppText style={styles.description} tone="muted" variant="bodySmall">{description}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    paddingHorizontal: spacing.page,
    paddingVertical: spacing.xl,
  },
  mark: {
    alignItems: 'center',
    borderColor: colors.border,
    borderRadius: radii.full,
    borderWidth: borders.width,
    height: 56,
    justifyContent: 'center',
    marginBottom: spacing.lg,
    width: 56,
  },
  markDot: {
    backgroundColor: colors.accent,
    borderRadius: radii.full,
    height: 8,
    width: 8,
  },
  center: {
    textAlign: 'center',
  },
  description: {
    marginTop: spacing.sm,
    maxWidth: 320,
    textAlign: 'center',
  },
});

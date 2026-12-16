import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { colors, spacing } from '@lp/brand';

import { AppText } from './AppText';

export function LoadingState({ label = 'Loading your account' }: { label?: string }) {
  return (
    <View accessibilityLabel={label} accessibilityRole="progressbar" style={styles.container}>
      <ActivityIndicator color={colors.accent} size="small" />
      <AppText tone="muted" variant="caption">{label}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    flex: 1,
    gap: spacing.md,
    justifyContent: 'center',
    minHeight: 180,
    padding: spacing.lg,
  },
});

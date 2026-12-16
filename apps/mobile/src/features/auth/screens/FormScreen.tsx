import type { PropsWithChildren } from 'react';
import { StyleSheet, View } from 'react-native';

import { spacing } from '@lp/brand';
import { AppText, Screen } from '@lp/ui-native';

/** Top-aligned form page with an eyebrow, title and optional intro. */
export function FormScreen({ eyebrow, title, intro, children }: PropsWithChildren<{ eyebrow?: string; title: string; intro?: string }>) {
  return (
    <Screen align="top" edges={['bottom']}>
      <View style={styles.header}>
        {eyebrow ? <AppText tone="accent" variant="eyebrow">{eyebrow.toUpperCase()}</AppText> : null}
        <AppText accessibilityRole="header" variant="display">{title}</AppText>
        {intro ? <AppText tone="muted">{intro}</AppText> : null}
      </View>
      <View style={styles.body}>{children}</View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: spacing.sm, marginBottom: spacing.sm },
  body: { gap: spacing.md },
});

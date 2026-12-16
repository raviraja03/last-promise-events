import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { spacing } from '@lp/brand';

import { AppText } from './AppText';

/** Eyebrow + title, optionally with a trailing action. */
export function SectionHeader({ eyebrow, title, action }: { eyebrow?: string; title: string; action?: ReactNode }) {
  return (
    <View style={styles.row}>
      <View style={styles.text}>
        {eyebrow ? <AppText tone="accent" variant="eyebrow">{eyebrow.toUpperCase()}</AppText> : null}
        <AppText accessibilityRole="header" variant="title">{title}</AppText>
      </View>
      {action}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    alignItems: 'flex-end',
    flexDirection: 'row',
    gap: spacing.md,
    justifyContent: 'space-between',
    marginTop: spacing.sm,
    width: '100%',
  },
  text: {
    flex: 1,
    gap: 4,
  },
});

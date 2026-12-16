import { StyleSheet, View } from 'react-native';

import { spacing } from '@lp/brand';
import { AppText } from '@lp/ui-native';

/** Label/value line inside a card. */
export function Detail({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={styles.detail}>
      <AppText tone="muted" variant={strong ? 'body' : 'bodySmall'}>{label}</AppText>
      <AppText style={styles.value} tone={strong ? 'accent' : 'text'} variant={strong ? 'heading' : 'bodySmall'}>{value}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  detail: { alignItems: 'baseline', flexDirection: 'row', gap: spacing.md, justifyContent: 'space-between' },
  value: { flex: 1, textAlign: 'right' },
});

import { View } from 'react-native';

import { AppText } from './AppText';
import { createStyles } from './theme';

/** Label/value line inside a card. `strong` is for totals. */
export function Detail({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  const styles = useStyles();
  return (
    <View accessibilityLabel={`${label}: ${value}`} accessible style={styles.detail}>
      <AppText tone="muted" variant={strong ? 'bodyStrong' : 'bodySmall'}>{label}</AppText>
      <AppText style={styles.value} variant={strong ? 'amount' : 'bodySmall'}>{value}</AppText>
    </View>
  );
}

const useStyles = createStyles((t) => ({
  detail: { alignItems: 'baseline', flexDirection: 'row', gap: t.spacing.md, justifyContent: 'space-between', minHeight: 28 },
  value: { flex: 1, textAlign: 'right' },
}));

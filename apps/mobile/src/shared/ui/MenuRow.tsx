import { Pressable, StyleSheet, View } from 'react-native';

import { accessibility, spacing } from '@lp/brand';
import { AppText } from '@lp/ui-native';

/** Full-width navigation row with an optional trailing value. */
export function MenuRow({ label, value, onPress, danger }: { label: string; value?: string; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <AppText style={danger ? styles.danger : null}>{label}</AppText>
      <View style={styles.trailing}>
        {value ? <AppText tone="accent" variant="bodySmall">{value}</AppText> : null}
        <AppText tone="muted">›</AppText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { alignItems: 'center', borderBottomColor: 'rgba(214, 173, 96, 0.2)', borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', justifyContent: 'space-between', minHeight: accessibility.minTouchTarget + 4, width: '100%' },
  pressed: { opacity: 0.6 },
  trailing: { alignItems: 'center', flexDirection: 'row', gap: spacing.sm },
  danger: { color: '#F2A7A7' },
});

import { StyleSheet, View } from 'react-native';

import { colors, palette, radii, spacing } from '@lp/brand';
import { AppText } from '@lp/ui-native';

export type Step = { label: string; detail?: string };

/** Vertical progress tracker. `current` is the index of the active step; earlier steps are done. Pass -1 when stopped. */
export function Steps({ steps, current }: { steps: readonly Step[]; current: number }) {
  return (
    <View accessibilityLabel={current >= 0 ? `Step ${current + 1} of ${steps.length}: ${steps[current]?.label}` : undefined} style={styles.list}>
      {steps.map((step, i) => {
        const done = current >= 0 && i < current;
        const active = i === current;
        return (
          <View key={step.label} style={styles.row}>
            <View style={styles.rail}>
              <View style={[styles.dot, done && styles.dotDone, active && styles.dotActive]}>
                {done ? <AppText tone="onAccent" variant="caption">✓</AppText> : null}
              </View>
              {i < steps.length - 1 ? <View style={[styles.line, done && styles.lineDone]} /> : null}
            </View>
            <View style={styles.text}>
              <AppText tone={active ? 'accent' : done ? 'text' : 'muted'} variant={active ? 'label' : 'bodySmall'}>{step.label}</AppText>
              {active && step.detail ? <AppText tone="muted" variant="bodySmall">{step.detail}</AppText> : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { width: '100%' },
  row: { flexDirection: 'row', gap: spacing.md, minHeight: 44 },
  rail: { alignItems: 'center', width: 22 },
  dot: { alignItems: 'center', borderColor: palette.stone, borderRadius: radii.full, borderWidth: 1, height: 22, justifyContent: 'center', width: 22 },
  dotDone: { backgroundColor: colors.accent, borderColor: colors.accent },
  dotActive: { borderColor: colors.accent, borderWidth: 2 },
  line: { backgroundColor: 'rgba(197, 191, 181, 0.35)', flex: 1, marginVertical: 2, width: 1 },
  lineDone: { backgroundColor: colors.accent },
  text: { flex: 1, gap: 2, paddingBottom: spacing.sm },
});

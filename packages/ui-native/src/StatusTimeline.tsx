import { View } from 'react-native';

import { AppText } from './AppText';
import { Icon } from './Icon';
import { createStyles, useTheme } from './theme';

export type TimelineStep = { label: string; detail?: string; meta?: string };

/**
 * Vertical progress tracker. `current` is the active step index (earlier steps are done); pass
 * `steps.length` when everything is complete and -1 for an informational list with no progress.
 */
export function StatusTimeline({ steps, current }: { steps: readonly TimelineStep[]; current: number }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const summary = current < 0 ? undefined : current >= steps.length ? 'All steps complete' : `Step ${current + 1} of ${steps.length}: ${steps[current]?.label}`;
  return (
    <View accessibilityLabel={summary} style={styles.list}>
      {steps.map((step, i) => {
        const done = current >= 0 && i < current;
        const active = i === current;
        const last = i === steps.length - 1;
        return (
          <View key={`${step.label}-${i}`} style={styles.row}>
            <View style={styles.rail}>
              <View style={[styles.dot, done && styles.dotDone, active && styles.dotActive]}>
                {done ? <Icon color={colors.onPrimary} name="check" size={12} /> : current < 0 ? <AppText tone="accent" variant="caption">{i + 1}</AppText> : null}
              </View>
              {!last ? <View style={[styles.line, done && styles.lineDone]} /> : null}
            </View>
            <View style={[styles.text, !last && styles.textGap]}>
              <AppText tone={active || done || current < 0 ? 'text' : 'muted'} variant={active ? 'bodyStrong' : 'body'}>{step.label}</AppText>
              {(active || current < 0) && step.detail ? <AppText tone="muted" variant="bodySmall">{step.detail}</AppText> : null}
              {step.meta ? <AppText tone="muted" variant="caption">{step.meta}</AppText> : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const useStyles = createStyles((t) => ({
  list: { width: '100%' },
  row: { flexDirection: 'row', gap: t.spacing.md },
  rail: { alignItems: 'center', width: 24 },
  dot: { alignItems: 'center', backgroundColor: t.colors.surface, borderColor: t.colors.borderStrong, borderRadius: t.radii.full, borderWidth: t.borders.width, height: 24, justifyContent: 'center', width: 24 },
  dotDone: { backgroundColor: t.colors.primary, borderColor: t.colors.primary },
  dotActive: { borderColor: t.colors.accent, borderWidth: 2 },
  line: { backgroundColor: t.colors.border, flex: 1, marginVertical: 2, minHeight: 16, width: 2 },
  lineDone: { backgroundColor: t.colors.primary },
  text: { flex: 1, gap: 2, paddingTop: 1 },
  textGap: { paddingBottom: t.spacing.md },
}));

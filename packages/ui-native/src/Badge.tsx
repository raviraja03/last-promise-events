import { View } from 'react-native';

import { AppText, type TextTone } from './AppText';
import { createStyles } from './theme';

export type BadgeTone = 'accent' | 'neutral' | 'success' | 'warning' | 'danger'
  /** @deprecated use `neutral`. */
  | 'muted';

const TEXT: Record<BadgeTone, TextTone> = { accent: 'accent', neutral: 'muted', muted: 'muted', success: 'success', warning: 'warning', danger: 'danger' };

/** Small status label on a tinted surface. Always words, never colour alone. */
export function Badge({ label, tone = 'neutral' }: { label: string; tone?: BadgeTone }) {
  const styles = useStyles();
  return (
    <View style={[styles.badge, styles[tone]]}>
      <AppText style={styles.text} tone={TEXT[tone]} variant="eyebrow">{label}</AppText>
    </View>
  );
}

const useStyles = createStyles((t) => ({
  badge: { alignSelf: 'flex-start', borderRadius: t.radii.full, paddingHorizontal: 10, paddingVertical: 4 },
  text: { fontSize: 10, letterSpacing: 1.2, lineHeight: 13 },
  accent: { backgroundColor: t.colors.surfaceSunken },
  neutral: { backgroundColor: t.colors.surfaceSunken },
  muted: { backgroundColor: t.colors.surfaceSunken },
  success: { backgroundColor: t.colors.successSurface },
  warning: { backgroundColor: t.colors.warningSurface },
  danger: { backgroundColor: t.colors.dangerSurface },
}));

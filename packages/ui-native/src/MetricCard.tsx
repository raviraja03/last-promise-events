import { Pressable, View } from 'react-native';

import { AppText } from './AppText';
import { createStyles } from './theme';

/**
 * A single business figure (Partner dashboard). Show only real values from the API: pass
 * `value={null}` while unknown and it renders a dash, never a made-up number.
 */
export function MetricCard({ label, value, caption, onPress }: { label: string; value: string | number | null; caption?: string; onPress?: () => void }) {
  const styles = useStyles();
  const a11y = `${label}: ${value ?? 'not available'}${caption ? `, ${caption}` : ''}`;
  const body = (
    <>
      <AppText tone="muted" variant="eyebrow">{label}</AppText>
      <AppText variant="amountLarge">{value ?? '—'}</AppText>
      {caption ? <AppText tone="muted" variant="caption">{caption}</AppText> : null}
    </>
  );
  if (!onPress) return <View accessibilityLabel={a11y} accessible style={styles.card}>{body}</View>;
  return <Pressable accessibilityLabel={a11y} accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.card, pressed && styles.pressed]}>{body}</Pressable>;
}

const useStyles = createStyles((t) => ({
  pressed: { opacity: t.opacity.pressed },
  card: { backgroundColor: t.colors.surface, borderColor: t.colors.border, borderRadius: t.radii.md, borderWidth: t.borders.width, flex: 1, gap: t.spacing.xs, minWidth: 140, padding: t.spacing.md },
}));

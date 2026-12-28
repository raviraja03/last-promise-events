import { View } from 'react-native';

import { AppText } from './AppText';
import { Button } from './Button';
import { Icon, type IconName } from './Icon';
import { createStyles, useTheme } from './theme';

/** Explains why a list is empty and offers the next step. */
export function EmptyState({ title, description, icon = 'sparkle', actionLabel, onAction }: { title: string; description: string; icon?: IconName; actionLabel?: string; onAction?: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={styles.container}>
      <View style={styles.mark}><Icon color={colors.accentDecor} name={icon} size="lg" /></View>
      <AppText accessibilityRole="header" align="center" variant="headline">{title}</AppText>
      <AppText align="center" style={styles.description} tone="muted" variant="bodySmall">{description}</AppText>
      {actionLabel && onAction ? <Button fullWidth={false} label={actionLabel} onPress={onAction} style={styles.action} variant="secondary" /> : null}
    </View>
  );
}

const useStyles = createStyles((t) => ({
  container: { alignItems: 'center', gap: t.spacing.sm, paddingHorizontal: t.spacing.lg, paddingVertical: t.spacing.xxl },
  mark: { alignItems: 'center', backgroundColor: t.colors.surfaceSunken, borderRadius: t.radii.full, height: 64, justifyContent: 'center', marginBottom: t.spacing.sm, width: 64 },
  description: { maxWidth: 320 },
  action: { alignSelf: 'center', marginTop: t.spacing.md },
}));

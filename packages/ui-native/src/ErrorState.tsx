import { View } from 'react-native';

import { AppText } from './AppText';
import { Button } from './Button';
import { Icon } from './Icon';
import { createStyles, useTheme } from './theme';

/** Something failed to load: what happened and a retry. */
export function ErrorState({ title = 'Something went wrong', message, actionLabel = 'Try again', onAction }: { title?: string; message: string; actionLabel?: string; onAction: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={styles.container}>
      <View style={styles.mark}><Icon color={colors.danger} name="warning" size="lg" /></View>
      <AppText accessibilityRole="header" align="center" variant="headline">{title}</AppText>
      <AppText accessibilityRole="alert" align="center" style={styles.message} tone="muted" variant="bodySmall">{message}</AppText>
      <Button fullWidth={false} label={actionLabel} onPress={onAction} style={styles.action} variant="secondary" />
    </View>
  );
}

const useStyles = createStyles((t) => ({
  container: { alignItems: 'center', flex: 1, gap: t.spacing.sm, justifyContent: 'center', paddingHorizontal: t.spacing.lg, paddingVertical: t.spacing.xxl },
  mark: { alignItems: 'center', backgroundColor: t.colors.dangerSurface, borderRadius: t.radii.full, height: 64, justifyContent: 'center', marginBottom: t.spacing.sm, width: 64 },
  message: { maxWidth: 340 },
  action: { alignSelf: 'center', marginTop: t.spacing.md },
}));

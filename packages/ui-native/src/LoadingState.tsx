import { ActivityIndicator, View } from 'react-native';

import { AppText } from './AppText';
import { createStyles, useTheme } from './theme';

/** Indeterminate wait for whole screens with no layout to preview. Prefer `Skeleton` for content. */
export function LoadingState({ label = 'Loading' }: { label?: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View accessibilityLabel={label} accessibilityRole="progressbar" style={styles.container}>
      <ActivityIndicator color={colors.accent} size="small" />
      <AppText tone="muted" variant="caption">{label}</AppText>
    </View>
  );
}

const useStyles = createStyles((t) => ({
  container: { alignItems: 'center', backgroundColor: t.colors.background, flex: 1, gap: t.spacing.md, justifyContent: 'center', minHeight: 180, padding: t.spacing.lg },
}));

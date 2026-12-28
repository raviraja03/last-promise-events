import { Pressable, View } from 'react-native';

import { AppText } from './AppText';
import { Icon } from './Icon';
import { createStyles, useTheme } from './theme';

/** Shown while the server can't be reached. Cached content stays visible below it. */
export function OfflineBanner({ visible, onRetry }: { visible: boolean; onRetry?: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  if (!visible) return null;
  return (
    <View accessibilityLiveRegion="polite" accessibilityRole="alert" style={styles.banner}>
      <Icon color={colors.textOnBand} name="offline" size="sm" />
      <AppText style={styles.text} tone="onBand" variant="bodySmall">{"You're offline. Showing what was last loaded."}</AppText>
      {onRetry ? (
        <Pressable accessibilityRole="button" hitSlop={12} onPress={onRetry}>
          <AppText tone="accentOnBand" variant="label">Retry</AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

const useStyles = createStyles((t) => ({
  banner: { alignItems: 'center', backgroundColor: t.colors.band, flexDirection: 'row', gap: t.spacing.sm, paddingHorizontal: t.spacing.gutter, paddingVertical: 10 },
  text: { flex: 1 },
}));

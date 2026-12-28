import type { PropsWithChildren } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppImage, type AppImageProps } from './AppImage';
import { createStyles } from './theme';

/**
 * Charcoal strip behind the status bar, for screens whose content scrolls under it after a band
 * (keeps light status-bar icons legible over ivory content).
 */
export function StatusBarScrim() {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  return <View pointerEvents="none" style={[styles.statusScrim, { height: insets.top }]} />;
}

/**
 * The charcoal brand band (website header/hero rhythm). Carries the logo and editorial headlines,
 * optionally over photography with a darkening scrim so text stays AA. Pads for the status bar
 * when `underStatusBar` is set.
 */
export function Band({ image, imageAlt, underStatusBar, minHeight, style, children }: PropsWithChildren<{ image?: AppImageProps['source']; imageAlt?: string; underStatusBar?: boolean; minHeight?: number; style?: StyleProp<ViewStyle> }>) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.band, { minHeight, paddingTop: (underStatusBar ? insets.top : 0) + 16 }, style]}>
      {image ? (
        <>
          <AppImage alt={imageAlt} decorative={!imageAlt} source={image} style={styles.fill} />
          <View style={[styles.fill, styles.scrim]} />
        </>
      ) : null}
      <View style={styles.content}>{children}</View>
    </View>
  );
}

const useStyles = createStyles((t) => ({
  band: { backgroundColor: t.colors.band, overflow: 'hidden', paddingBottom: t.spacing.lg, paddingHorizontal: t.spacing.gutter, width: '100%' },
  fill: { bottom: 0, left: 0, position: 'absolute', right: 0, top: 0 },
  // One even scrim (no seams); 0.6 keeps ivory and gilt text above AA over the brightest photo areas.
  scrim: { backgroundColor: 'rgba(8, 8, 8, 0.6)' },
  statusScrim: { backgroundColor: t.colors.band, left: 0, position: 'absolute', right: 0, top: 0 },
  content: { alignSelf: 'center', flexGrow: 1, gap: t.spacing.sm, maxWidth: t.layout.maxContentWidth, width: '100%' },
}));

import { View } from 'react-native';
import { Link, router } from 'expo-router';

import { brandImages } from '@lp/brand';
import { AppText, Band, Button, createStyles, Logo, TextLink } from '@lp/ui-native';

import { useBandStatusBar } from '@/shared/ui/useBandStatusBar';

/** Full-bleed brand moment over the website's hero photography. */
export function WelcomeScreen() {
  const styles = useStyles();
  useBandStatusBar();
  return (
    <View style={styles.root}>
      <Band image={brandImages.hero} style={styles.band} underStatusBar>
        <View style={styles.content}>
          <Logo style={styles.logo} />
          <View style={styles.copy}>
            <AppText tone="accentOnBand" variant="eyebrow">Weddings · Celebrations · Brand experiences</AppText>
            <AppText accessibilityRole="header" tone="onBand" variant="display">The experience begins here.</AppText>
            <AppText tone="onBandMuted">Discover verified vendors, compare quotations and book with confidence — all in one place.</AppText>
          </View>
          <View style={styles.actions}>
            <Link asChild href="/register"><Button accessibilityRole="link" label="Create an account" size="lg" variant="onBand" /></Link>
            <Link asChild href="/login"><Button accessibilityRole="link" label="Log in" size="lg" variant="onBandSecondary" /></Link>
            <View style={styles.browse}>
              <TextLink accessibilityRole="button" center label="Continue browsing" onPress={() => (router.canGoBack() ? router.back() : router.replace('/home'))} tone="onBand" />
            </View>
          </View>
        </View>
      </Band>
    </View>
  );
}

const useStyles = createStyles((t) => ({
  root: { backgroundColor: t.colors.band, flex: 1 },
  content: { flex: 1, justifyContent: 'space-between', paddingBottom: t.spacing.xl },
  logo: { alignSelf: 'flex-start', height: 48, width: 150 },
  copy: { gap: t.spacing.md, marginTop: 'auto', paddingBottom: t.spacing.xl },
  actions: { gap: t.spacing.sm },
  band: { flex: 1 },
  browse: { marginTop: t.spacing.sm },
}));

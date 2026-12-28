import { View } from 'react-native';

import { brandImages } from '@lp/brand';
import { AppText, Band, createStyles, Logo } from '@lp/ui-native';

/** Entry screen. Log in and registration actions are added with the auth feature. */
export function WelcomeScreen() {
  const styles = useStyles();
  return (
    <View style={styles.root}>
      <Band image={brandImages.hero} style={styles.band} underStatusBar>
        <View style={styles.content}>
          <Logo style={styles.logo} />
          <View style={styles.copy}>
            <AppText tone="accentOnBand" variant="eyebrow">Last Promise Partner</AppText>
            <AppText accessibilityRole="header" tone="onBand" variant="display">Grow your events business.</AppText>
            <AppText tone="onBandMuted">Manage enquiries, quotations and bookings in one place.</AppText>
          </View>
        </View>
      </Band>
    </View>
  );
}

const useStyles = createStyles((t) => ({
  root: { backgroundColor: t.colors.band, flex: 1 },
  band: { flex: 1 },
  content: { flex: 1, justifyContent: 'space-between', paddingBottom: t.spacing.xl },
  logo: { alignSelf: 'flex-start', height: 48, width: 150 },
  copy: { gap: t.spacing.md, marginTop: 'auto', paddingBottom: t.spacing.xl },
}));

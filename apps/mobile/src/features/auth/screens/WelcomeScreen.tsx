import { StyleSheet, View } from 'react-native';
import { Link, router } from 'expo-router';

import { layout, spacing } from '@lp/brand';
import { AppText, Button, Logo, Screen, TextLink } from '@lp/ui-native';

export function WelcomeScreen() {
  return (
    <Screen>
      <View style={styles.content}>
        <Logo style={styles.logo} />
        <AppText style={styles.center} tone="accent" variant="eyebrow">EVENT EXPERIENCES · TECHNOLOGY</AppText>
        <AppText accessibilityRole="header" style={[styles.center, styles.title]} variant="display">The experience{'\n'}begins here.</AppText>
        <AppText style={styles.description} tone="muted">A considered space for the moments worth bringing to life.</AppText>
        <View style={styles.actions}>
          <Link asChild href="/login"><Button accessibilityRole="link" label="Log in" /></Link>
          <Link asChild href="/register"><Button accessibilityRole="link" label="Create an account" variant="secondary" /></Link>
          <TextLink label="Continue browsing" onPress={() => (router.canGoBack() ? router.back() : router.replace('/home'))} />
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.page, width: '100%' },
  logo: { height: 84, marginBottom: spacing.xl, maxWidth: layout.maxTextWidth, width: '100%' },
  center: { textAlign: 'center' },
  title: { marginTop: spacing.md },
  description: { marginTop: spacing.md, maxWidth: 300, textAlign: 'center' },
  actions: { alignItems: 'center', gap: spacing.sm, marginTop: spacing.xl, width: '100%' },
});

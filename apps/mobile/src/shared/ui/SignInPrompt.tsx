import { StyleSheet, View } from 'react-native';
import { Link } from 'expo-router';

import { spacing } from '@lp/brand';
import { AppText, Button, Screen } from '@lp/ui-native';

/** Shown on tabs that need an account when browsing as a guest. */
export function SignInPrompt({ title, description }: { title: string; description: string }) {
  return (
    <Screen edges={['top']}>
      <View style={styles.content}>
        <AppText tone="accent" variant="eyebrow">LAST PROMISE</AppText>
        <AppText accessibilityRole="header" style={styles.center} variant="title">{title}</AppText>
        <AppText style={styles.center} tone="muted">{description}</AppText>
        <View style={styles.actions}>
          <Link asChild href="/login"><Button accessibilityRole="link" label="Log in" /></Link>
          <Link asChild href="/register"><Button accessibilityRole="link" label="Create an account" variant="secondary" /></Link>
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.page, width: '100%' },
  center: { maxWidth: 320, textAlign: 'center' },
  actions: { alignItems: 'center', gap: spacing.sm, marginTop: spacing.md, width: '100%' },
});

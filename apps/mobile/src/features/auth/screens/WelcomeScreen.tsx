import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Link } from 'expo-router';

import { AppScreen } from '@/shared/ui/AppScreen';
import { colors, spacing } from '@/shared/theme/tokens';

export function WelcomeScreen() {
  return (
    <AppScreen>
      <View style={styles.content}>
        <Image accessibilityLabel="LAST PROMISE Events" resizeMode="contain" source={require('@/assets/images/last-promise-logo.png')} style={styles.logo} />
        <Text style={styles.eyebrow}>EVENT EXPERIENCES · TECHNOLOGY</Text>
        <Text accessibilityRole="header" style={styles.title}>The experience{'\n'}begins here.</Text>
        <Text style={styles.description}>A considered space for the moments worth bringing to life.</Text>
        <View style={styles.actions}>
          <Link asChild href="/(public)/login"><Pressable accessibilityRole="link" style={styles.primaryAction}><Text style={styles.primaryActionText}>Log in</Text></Pressable></Link>
          <Link asChild href="/(public)/register"><Pressable accessibilityRole="link" style={styles.secondaryAction}><Text style={styles.secondaryActionText}>Create an account</Text></Pressable></Link>
        </View>
      </View>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  content: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.page, width: '100%' },
  logo: { height: 84, marginBottom: spacing.xl, maxWidth: 340, width: '100%' },
  eyebrow: { color: colors.accent, fontSize: 10, fontWeight: '600', letterSpacing: 2.2, textAlign: 'center' },
  title: { color: colors.text, fontSize: 36, fontWeight: '300', letterSpacing: -0.8, lineHeight: 44, marginTop: spacing.md, textAlign: 'center' },
  description: { color: colors.muted, fontSize: 15, lineHeight: 24, marginTop: spacing.md, maxWidth: 300, textAlign: 'center' },
  actions: { alignItems: 'center', gap: spacing.sm, marginTop: spacing.xl, width: '100%' },
  primaryAction: { alignItems: 'center', backgroundColor: colors.accent, borderRadius: 4, justifyContent: 'center', minHeight: 48, maxWidth: 360, width: '100%' },
  primaryActionText: { color: colors.background, fontSize: 14, fontWeight: '600' },
  secondaryAction: { alignItems: 'center', borderColor: colors.accent, borderRadius: 4, borderWidth: 1, justifyContent: 'center', minHeight: 48, maxWidth: 360, width: '100%' },
  secondaryActionText: { color: colors.accent, fontSize: 14, fontWeight: '600' },
});

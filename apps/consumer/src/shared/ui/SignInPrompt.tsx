import { View } from 'react-native';
import { Link } from 'expo-router';

import { AppText, Button, createStyles, Icon, type IconName, PageHeader, Screen, useTheme } from '@lp/ui-native';

/** Shown on tabs that need an account when browsing as a guest. */
export function SignInPrompt({ eyebrow, title, description, icon = 'lock' }: { eyebrow?: string; title: string; description: string; icon?: IconName }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Screen edges={['top']}>
      {eyebrow ? <PageHeader eyebrow={eyebrow} title={title} /> : null}
      <View style={styles.card}>
        <View style={styles.mark}><Icon color={colors.accentDecor} name={icon} size="lg" /></View>
        {!eyebrow ? <AppText accessibilityRole="header" align="center" variant="headline">{title}</AppText> : null}
        <AppText align="center" style={styles.text} tone="muted">{description}</AppText>
        <View style={styles.actions}>
          <Link asChild href="/login"><Button accessibilityRole="link" label="Log in" /></Link>
          <Link asChild href="/register"><Button accessibilityRole="link" label="Create an account" variant="secondary" /></Link>
        </View>
      </View>
    </Screen>
  );
}

const useStyles = createStyles((t) => ({
  card: { alignItems: 'center', backgroundColor: t.colors.surface, borderColor: t.colors.border, borderRadius: t.radii.md, borderWidth: t.borders.width, gap: t.spacing.md, marginTop: t.spacing.md, padding: t.spacing.lg },
  mark: { alignItems: 'center', backgroundColor: t.colors.surfaceSunken, borderRadius: t.radii.full, height: 64, justifyContent: 'center', width: 64 },
  text: { maxWidth: 340 },
  actions: { alignSelf: 'stretch', gap: t.spacing.sm, marginTop: t.spacing.sm },
}));

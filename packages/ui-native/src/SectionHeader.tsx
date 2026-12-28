import type { ReactNode } from 'react';
import { View } from 'react-native';

import { AppText } from './AppText';
import { createStyles } from './theme';

/** Section heading: optional eyebrow, editorial title, optional trailing action ("See all"). */
export function SectionHeader({ eyebrow, title, description, action }: { eyebrow?: string; title: string; description?: string; action?: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.row}>
      <View style={styles.text}>
        {eyebrow ? <AppText tone="accent" variant="eyebrow">{eyebrow}</AppText> : null}
        <AppText accessibilityRole="header" variant="headline">{title}</AppText>
        {description ? <AppText tone="muted" variant="bodySmall">{description}</AppText> : null}
      </View>
      {action}
    </View>
  );
}

/** Top-of-page header for tab screens (AppHeader for large titles): eyebrow, display title, trailing actions. */
export function PageHeader({ eyebrow, title, subtitle, actions }: { eyebrow?: string; title: string; subtitle?: string; actions?: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.page}>
      <View style={styles.text}>
        {eyebrow ? <AppText tone="accent" variant="eyebrow">{eyebrow}</AppText> : null}
        <AppText accessibilityRole="header" variant="title">{title}</AppText>
        {subtitle ? <AppText tone="muted" variant="bodySmall">{subtitle}</AppText> : null}
      </View>
      {actions ? <View style={styles.actions}>{actions}</View> : null}
    </View>
  );
}

const useStyles = createStyles((t) => ({
  row: { alignItems: 'flex-end', flexDirection: 'row', gap: t.spacing.md, justifyContent: 'space-between', marginTop: t.spacing.lg, width: '100%' },
  page: { alignItems: 'flex-start', flexDirection: 'row', gap: t.spacing.md, justifyContent: 'space-between', paddingTop: t.spacing.sm, width: '100%' },
  text: { flex: 1, gap: t.spacing.xs },
  actions: { flexDirection: 'row', gap: t.spacing.xs, marginRight: -t.spacing.sm },
}));

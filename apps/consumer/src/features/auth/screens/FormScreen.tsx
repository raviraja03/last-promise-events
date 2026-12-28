import type { PropsWithChildren, ReactNode } from 'react';
import { View } from 'react-native';

import { AppText, createStyles, Screen } from '@lp/ui-native';

/** Form page under a native header: eyebrow, editorial title, intro, fields, optional pinned footer. */
export function FormScreen({ eyebrow, title, intro, footer, children }: PropsWithChildren<{ eyebrow?: string; title: string; intro?: string; footer?: ReactNode }>) {
  const styles = useStyles();
  return (
    <Screen edges={['bottom']} footer={footer}>
      <View style={styles.header}>
        {eyebrow ? <AppText tone="accent" variant="eyebrow">{eyebrow}</AppText> : null}
        <AppText accessibilityRole="header" variant="title">{title}</AppText>
        {intro ? <AppText tone="muted">{intro}</AppText> : null}
      </View>
      <View style={styles.body}>{children}</View>
    </Screen>
  );
}

const useStyles = createStyles((t) => ({
  header: { gap: t.spacing.sm, marginBottom: t.spacing.sm },
  body: { gap: t.spacing.md + 4 },
}));

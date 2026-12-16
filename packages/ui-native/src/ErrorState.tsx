import { StyleSheet, View } from 'react-native';

import { layout, spacing } from '@lp/brand';

import { AppText } from './AppText';
import { Button } from './Button';

export function ErrorState({
  title = 'Something went wrong',
  message,
  actionLabel = 'Try again',
  onAction,
}: {
  title?: string;
  message: string;
  actionLabel?: string;
  onAction: () => void;
}) {
  return (
    <View style={styles.container}>
      <AppText accessibilityRole="header" style={styles.center} variant="title">{title}</AppText>
      <AppText accessibilityRole="alert" style={styles.message} tone="muted" variant="bodySmall">{message}</AppText>
      <Button fullWidth={false} label={actionLabel} onPress={onAction} style={styles.action} variant="secondary" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    padding: spacing.page,
  },
  center: {
    textAlign: 'center',
  },
  message: {
    marginTop: spacing.md,
    maxWidth: layout.maxTextWidth,
    textAlign: 'center',
  },
  action: {
    marginTop: spacing.xl,
  },
});

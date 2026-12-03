import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, spacing } from '@/shared/theme/tokens';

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
      <Text accessibilityRole="header" style={styles.title}>{title}</Text>
      <Text accessibilityRole="alert" style={styles.message}>{message}</Text>
      <Pressable accessibilityRole="button" onPress={onAction} style={styles.button}>
        <Text style={styles.buttonLabel}>{actionLabel}</Text>
      </Pressable>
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
  title: {
    color: colors.text,
    fontSize: 22,
    fontWeight: '500',
    textAlign: 'center',
  },
  message: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 22,
    marginTop: spacing.md,
    maxWidth: 340,
    textAlign: 'center',
  },
  button: {
    borderColor: colors.accent,
    borderRadius: 4,
    borderWidth: 1,
    marginTop: spacing.xl,
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  buttonLabel: {
    color: colors.accent,
    fontSize: 14,
    fontWeight: '600',
  },
});

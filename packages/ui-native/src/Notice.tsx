import { StyleSheet, View } from 'react-native';

import { borders, radii, spacing } from '@lp/brand';

import { AppText } from './AppText';

/** Inline message for form-level errors and confirmations. */
export function Notice({ message, tone = 'info' }: { message: string; tone?: 'info' | 'error' | 'success' }) {
  return (
    <View
      accessibilityLiveRegion="polite"
      accessibilityRole={tone === 'error' ? 'alert' : 'text'}
      style={[styles.notice, tone === 'error' && styles.error, tone === 'success' && styles.success]}
    >
      <AppText style={tone === 'error' ? styles.errorText : null} variant="bodySmall">{message}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  notice: {
    borderColor: 'rgba(214, 173, 96, 0.45)',
    borderLeftWidth: 3,
    borderRadius: radii.sm,
    borderWidth: borders.width,
    padding: spacing.md,
    width: '100%',
  },
  error: {
    borderColor: '#F2A7A7',
  },
  success: {
    borderColor: '#9FD3A8',
  },
  errorText: {
    color: '#F2A7A7',
  },
});

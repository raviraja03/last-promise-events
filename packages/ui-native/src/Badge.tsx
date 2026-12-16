import { StyleSheet, View } from 'react-native';

import { borders, colors, radii } from '@lp/brand';

import { AppText } from './AppText';

export type BadgeTone = 'accent' | 'muted' | 'danger';

/** Small status label. Pair with words, never colour alone. */
export function Badge({ label, tone = 'accent' }: { label: string; tone?: BadgeTone }) {
  return (
    <View style={[styles.badge, tone === 'muted' && styles.muted, tone === 'danger' && styles.danger]}>
      <AppText style={[styles.text, tone === 'danger' && styles.dangerText]} tone={tone === 'muted' ? 'muted' : 'accent'} variant="eyebrow">{label.toUpperCase()}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'flex-start',
    borderColor: colors.accent,
    borderRadius: radii.full,
    borderWidth: borders.width,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  muted: {
    borderColor: 'rgba(197, 191, 181, 0.5)',
  },
  danger: {
    borderColor: '#F2A7A7',
  },
  text: {
    letterSpacing: 1.2,
  },
  dangerText: {
    color: '#F2A7A7',
  },
});

import type React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { accessibility, borders, colors, radii, spacing } from '@lp/brand';

import { AppText } from './AppText';

export type ChipOption<T extends string> = { value: T; label: string };

/** Single-choice chips (radio semantics). Pass `allowClear` to let the selection be removed. */
export function ChipGroup<T extends string>({ label, options, value, onChange, allowClear, scroll }: {
  label?: string;
  /** One horizontally scrolling row instead of wrapping lines. */
  scroll?: boolean;
  options: readonly ChipOption<T>[];
  value: T | undefined | null;
  onChange: (value: T | undefined) => void;
  allowClear?: boolean;
}) {
  return (
    <View accessibilityLabel={label} accessibilityRole="radiogroup" style={styles.container}>
      {label ? <AppText tone="muted" variant="eyebrow">{label.toUpperCase()}</AppText> : null}
      <Row scroll={scroll}>
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <Pressable
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              key={option.value}
              onPress={() => onChange(selected && allowClear ? undefined : option.value)}
              style={[styles.chip, selected && styles.selected]}
            >
              <AppText tone={selected ? 'onAccent' : 'text'} variant="bodySmall">{option.label}</AppText>
            </Pressable>
          );
        })}
      </Row>
    </View>
  );
}

function Row({ scroll, children }: { scroll?: boolean; children: React.ReactNode }) {
  if (!scroll) return <View style={styles.row}>{children}</View>;
  return <ScrollView contentContainerStyle={styles.scrollRow} horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false}>{children}</ScrollView>;
}

const styles = StyleSheet.create({
  container: {
    gap: 6,
    width: '100%',
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  scrollRow: {
    gap: spacing.sm,
    paddingRight: spacing.lg,
  },
  chip: {
    borderColor: 'rgba(214, 173, 96, 0.45)',
    borderRadius: radii.full,
    borderWidth: borders.width,
    justifyContent: 'center',
    minHeight: accessibility.minTouchTarget - 8,
    paddingHorizontal: 14,
  },
  selected: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
});

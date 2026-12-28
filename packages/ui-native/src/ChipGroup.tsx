import type React from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { accessibility } from '@lp/brand';

import { AppText } from './AppText';
import { haptics } from './haptics';
import { Icon, type IconName } from './Icon';
import { createStyles, useTheme } from './theme';

export type ChipOption<T extends string> = { value: T; label: string };

/** A single selectable chip (AppChip). */
export function Chip({ label, selected, onPress, icon, role = 'radio' }: { label: string; selected?: boolean; onPress: () => void; icon?: IconName; role?: 'radio' | 'checkbox' | 'button' }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityState={role === 'button' ? undefined : { checked: Boolean(selected) }}
      hitSlop={{ top: 2, bottom: 2 }}
      onPress={() => { haptics.selection(); onPress(); }}
      style={({ pressed }) => [styles.chip, selected && styles.selected, pressed && styles.pressed]}
    >
      {selected && role !== 'button' ? <Icon color={colors.onPrimary} name="check" size="sm" /> : icon ? <Icon color={colors.text} name={icon} size="sm" /> : null}
      <AppText tone={selected ? 'onPrimary' : 'text'} variant="label">{label}</AppText>
    </Pressable>
  );
}

/** Single-choice chips (radio semantics). `allowClear` lets the selection be removed. */
export function ChipGroup<T extends string>({ label, options, value, onChange, allowClear, scroll }: {
  label?: string;
  /** One horizontally scrolling row instead of wrapping lines. */
  scroll?: boolean;
  options: readonly ChipOption<T>[];
  value: T | undefined | null;
  onChange: (value: T | undefined) => void;
  allowClear?: boolean;
}) {
  const styles = useStyles();
  const chips = options.map((option) => {
    const selected = option.value === value;
    return <Chip key={option.value} label={option.label} onPress={() => onChange(selected && allowClear ? undefined : option.value)} selected={selected} />;
  });
  return (
    <View accessibilityLabel={label} accessibilityRole="radiogroup" style={styles.container}>
      {label ? <AppText variant="caption">{label}</AppText> : null}
      <Row scroll={scroll}>{chips}</Row>
    </View>
  );
}

function Row({ scroll, children }: { scroll?: boolean; children: React.ReactNode }) {
  const styles = useStyles();
  if (!scroll) return <View style={styles.row}>{children}</View>;
  return <ScrollView contentContainerStyle={styles.scrollRow} horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} style={styles.scroll}>{children}</ScrollView>;
}

const useStyles = createStyles((t) => ({
  container: { gap: t.spacing.sm, width: '100%' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.sm },
  scroll: { marginHorizontal: -t.spacing.gutter },
  scrollRow: { gap: t.spacing.sm, paddingHorizontal: t.spacing.gutter },
  chip: {
    alignItems: 'center',
    backgroundColor: t.colors.surface,
    borderColor: t.colors.border,
    borderRadius: t.radii.full,
    borderWidth: t.borders.width,
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'center',
    // 44pt visible; hitSlop extends the target to 48.
    minHeight: accessibility.minTouchTarget - 4,
    paddingHorizontal: 14,
  },
  selected: { backgroundColor: t.colors.primary, borderColor: t.colors.primary },
  pressed: { opacity: t.opacity.pressed },
}));

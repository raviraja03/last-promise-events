import { useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';

import { accessibility, borders, colors, palette, radii, spacing } from '@lp/brand';

import { AppText } from './AppText';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const pad = (n: number) => String(n).padStart(2, '0');
const iso = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
const todayIso = () => { const t = new Date(); return iso(t.getFullYear(), t.getMonth(), t.getDate()); };

export function formatIsoDate(value: string) {
  const [y, m, d] = value.split('-').map(Number);
  return `${d} ${MONTHS[(m ?? 1) - 1]?.slice(0, 3)} ${y}`;
}

export type DateFieldProps = {
  label: string;
  /** `YYYY-MM-DD`, or empty for no date. */
  value: string;
  onChange: (value: string) => void;
  error?: string;
  hint?: string;
  /** Earliest selectable date (`YYYY-MM-DD`); defaults to today. */
  minDate?: string;
  placeholder?: string;
};

/** Date input with a brand-styled month calendar. No native dependency. */
export function DateField({ label, value, onChange, error, hint, minDate = todayIso(), placeholder = 'Choose a date' }: DateFieldProps) {
  const [open, setOpen] = useState(false);
  const initial = (value || minDate).split('-').map(Number);
  const [year, setYear] = useState(initial[0]!);
  const [month, setMonth] = useState(initial[1]! - 1);

  const first = new Date(year, month, 1);
  const lead = (first.getDay() + 6) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  const cells: (number | null)[] = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  const canGoBack = iso(year, month, 1) > minDate.slice(0, 8) + '01';

  function shift(delta: number) {
    const next = new Date(year, month + delta, 1);
    setYear(next.getFullYear());
    setMonth(next.getMonth());
  }

  return (
    <View style={styles.container}>
      <AppText tone="muted" variant="eyebrow">{label.toUpperCase()}</AppText>
      <Pressable accessibilityHint="Opens a calendar" accessibilityLabel={`${label}: ${value ? formatIsoDate(value) : 'not set'}`} accessibilityRole="button" onPress={() => setOpen(true)} style={[styles.input, error ? styles.inputError : null]}>
        <AppText tone={value ? 'text' : 'muted'}>{value ? formatIsoDate(value) : placeholder}</AppText>
        <AppText tone="accent" variant="label">📅</AppText>
      </Pressable>
      {hint && !error ? <AppText tone="muted" variant="bodySmall">{hint}</AppText> : null}
      {error ? <AppText accessibilityRole="alert" style={styles.error} variant="bodySmall">{error}</AppText> : null}

      <Modal animationType="fade" onRequestClose={() => setOpen(false)} transparent visible={open}>
        <Pressable accessibilityLabel="Close calendar" onPress={() => setOpen(false)} style={styles.backdrop}>
          <Pressable onPress={() => undefined} style={styles.sheet}>
            <View style={styles.header}>
              <Pressable accessibilityLabel="Previous month" accessibilityRole="button" disabled={!canGoBack} onPress={() => shift(-1)} style={[styles.nav, !canGoBack && styles.disabled]}><AppText tone="accent" variant="title">‹</AppText></Pressable>
              <AppText accessibilityRole="header" variant="heading">{MONTHS[month]} {year}</AppText>
              <Pressable accessibilityLabel="Next month" accessibilityRole="button" onPress={() => shift(1)} style={styles.nav}><AppText tone="accent" variant="title">›</AppText></Pressable>
            </View>
            <View style={styles.grid}>
              {WEEKDAYS.map((w) => <View key={w} style={styles.cell}><AppText tone="muted" variant="caption">{w}</AppText></View>)}
              {cells.map((day, i) => {
                if (day === null) return <View key={`e${i}`} style={styles.cell} />;
                const date = iso(year, month, day);
                const disabled = date < minDate;
                const selected = date === value;
                return (
                  <Pressable accessibilityLabel={formatIsoDate(date)} accessibilityRole="button" accessibilityState={{ disabled, selected }} disabled={disabled} key={date} onPress={() => { onChange(date); setOpen(false); }} style={styles.cell}>
                    <View style={[styles.day, selected && styles.daySelected]}>
                      <AppText style={disabled ? styles.dimmed : null} tone={selected ? 'onAccent' : 'text'} variant="bodySmall">{day}</AppText>
                    </View>
                  </Pressable>
                );
              })}
            </View>
            <View style={styles.footer}>
              {value ? <Pressable accessibilityRole="button" onPress={() => { onChange(''); setOpen(false); }} style={styles.footerButton}><AppText tone="muted" variant="label">Clear date</AppText></Pressable> : <View />}
              <Pressable accessibilityRole="button" onPress={() => setOpen(false)} style={styles.footerButton}><AppText tone="accent" variant="label">Close</AppText></Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 6, width: '100%' },
  input: {
    alignItems: 'center', borderColor: 'rgba(214, 173, 96, 0.45)', borderRadius: radii.sm, borderWidth: borders.width,
    flexDirection: 'row', justifyContent: 'space-between', minHeight: accessibility.minTouchTarget, paddingHorizontal: spacing.md,
  },
  inputError: { borderColor: '#F2A7A7' },
  error: { color: '#F2A7A7' },
  backdrop: { alignItems: 'center', backgroundColor: 'rgba(8, 8, 8, 0.7)', flex: 1, justifyContent: 'center', padding: spacing.lg },
  sheet: { backgroundColor: palette.espresso, borderColor: 'rgba(214, 173, 96, 0.35)', borderRadius: 12, borderWidth: borders.width, maxWidth: 380, padding: spacing.md, width: '100%' },
  header: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: spacing.sm },
  nav: { alignItems: 'center', justifyContent: 'center', minHeight: accessibility.minTouchTarget, minWidth: accessibility.minTouchTarget },
  disabled: { opacity: 0.3 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { alignItems: 'center', height: 44, justifyContent: 'center', width: `${100 / 7}%` },
  day: { alignItems: 'center', borderRadius: radii.full, height: 38, justifyContent: 'center', width: 38 },
  daySelected: { backgroundColor: colors.accent },
  dimmed: { opacity: 0.3 },
  footer: { flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.sm },
  footerButton: { justifyContent: 'center', minHeight: accessibility.minTouchTarget, paddingHorizontal: spacing.sm },
});


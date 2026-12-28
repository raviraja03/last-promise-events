import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { haptics } from './haptics';
import { AppText } from './AppText';
import { IconButton } from './IconButton';
import { createStyles } from './theme';

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = [['M', 'Monday'], ['T', 'Tuesday'], ['W', 'Wednesday'], ['T', 'Thursday'], ['F', 'Friday'], ['S', 'Saturday'], ['S', 'Sunday']] as const;
const pad = (n: number) => String(n).padStart(2, '0');
export const isoDate = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
export const todayIso = () => { const t = new Date(); return isoDate(t.getFullYear(), t.getMonth(), t.getDate()); };

export function formatIsoDate(value: string) {
  const [y, m, d] = value.split('-').map(Number);
  return `${d} ${MONTHS[(m ?? 1) - 1]?.slice(0, 3)} ${y}`;
}

export type DayMark = 'booked' | 'blocked' | 'event';

export type MonthCalendarProps = {
  /** Selected `YYYY-MM-DD`. */
  value?: string;
  onSelect?: (date: string) => void;
  /** Earliest selectable date. */
  minDate?: string;
  /** Marks shown under days (availability for partners, events for consumers). Words are in the label. */
  marks?: Record<string, DayMark>;
  /** Initial month shown (`YYYY-MM-DD`); defaults to the value or today. */
  initialDate?: string;
  onMonthChange?: (firstDay: string) => void;
};

const MARK_LABEL: Record<DayMark, string> = { booked: 'booked', blocked: 'unavailable', event: 'your event' };

/** Month grid with keyboard/screen-reader labels, disabled past days and optional day marks. */
export function MonthCalendar({ value, onSelect, minDate, marks, initialDate, onMonthChange }: MonthCalendarProps) {
  const styles = useStyles();
  const start = (initialDate || value || todayIso()).split('-').map(Number);
  const [year, setYear] = useState(start[0]!);
  const [month, setMonth] = useState(start[1]! - 1);
  const lead = (new Date(year, month, 1).getDay() + 6) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  const cells: (number | null)[] = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  const canGoBack = !minDate || isoDate(year, month, 1) > minDate.slice(0, 8) + '01';
  const today = todayIso();

  function shift(delta: number) {
    const next = new Date(year, month + delta, 1);
    setYear(next.getFullYear());
    setMonth(next.getMonth());
    onMonthChange?.(isoDate(next.getFullYear(), next.getMonth(), 1));
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.header}>
        <IconButton disabled={!canGoBack} icon="chevronLeft" label="Previous month" onPress={() => shift(-1)} />
        <AppText accessibilityLiveRegion="polite" accessibilityRole="header" variant="heading">{MONTHS[month]} {year}</AppText>
        <IconButton icon="chevronRight" label="Next month" onPress={() => shift(1)} />
      </View>
      <View style={styles.grid}>
        {WEEKDAYS.map(([short, long]) => <View accessibilityLabel={long} key={long} style={styles.cell}><AppText tone="muted" variant="caption">{short}</AppText></View>)}
        {cells.map((day, i) => {
          if (day === null) return <View key={`e${i}`} style={styles.cell} />;
          const date = isoDate(year, month, day);
          const disabled = Boolean(minDate && date < minDate) || !onSelect;
          const selected = date === value;
          const mark = marks?.[date];
          return (
            <Pressable
              accessibilityLabel={`${formatIsoDate(date)}${date === today ? ', today' : ''}${mark ? `, ${MARK_LABEL[mark]}` : ''}`}
              accessibilityRole="button"
              accessibilityState={{ disabled, selected }}
              disabled={disabled}
              key={date}
              onPress={() => { haptics.selection(); onSelect?.(date); }}
              style={styles.cell}
            >
              <View style={[styles.day, date === today && styles.today, selected && styles.selected]}>
                <AppText style={disabled && onSelect ? styles.dimmed : null} tone={selected ? 'onPrimary' : 'text'} variant="bodySmall">{day}</AppText>
              </View>
              {mark ? <View style={[styles.mark, styles[mark]]} /> : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const useStyles = createStyles((t) => ({
  wrap: { width: '100%' },
  header: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: t.spacing.xs },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { alignItems: 'center', height: 48, justifyContent: 'center', width: `${100 / 7}%` },
  day: { alignItems: 'center', borderRadius: t.radii.full, height: 38, justifyContent: 'center', width: 38 },
  today: { borderColor: t.colors.borderStrong, borderWidth: t.borders.width },
  selected: { backgroundColor: t.colors.primary, borderColor: t.colors.primary },
  dimmed: { opacity: 0.35 },
  mark: { borderRadius: 2, bottom: 3, height: 4, position: 'absolute', width: 4 },
  booked: { backgroundColor: t.colors.accentDecor },
  blocked: { backgroundColor: t.colors.textMuted },
  event: { backgroundColor: t.colors.success },
}));

import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { accessibility } from '@lp/brand';

import { AppText } from './AppText';
import { BottomSheet } from './BottomSheet';
import { Button } from './Button';
import { formatIsoDate, MonthCalendar, todayIso } from './Calendar';
import { Icon } from './Icon';
import { FormError } from './Notice';
import { createStyles, useTheme } from './theme';

export { formatIsoDate } from './Calendar';

export type DateFieldProps = {
  label: string;
  /** `YYYY-MM-DD`, or empty for no date. */
  value: string;
  onChange: (value: string) => void;
  error?: string;
  hint?: string;
  optional?: boolean;
  /** Earliest selectable date (`YYYY-MM-DD`); defaults to today. */
  minDate?: string;
  placeholder?: string;
};

/** Date input that opens a month calendar in a bottom sheet. */
export function DateField({ label, value, onChange, error, hint, optional, minDate = todayIso(), placeholder = 'Choose a date' }: DateFieldProps) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.container}>
      <View style={styles.labelRow}>
        <AppText variant="caption">{label}</AppText>
        {optional ? <AppText tone="muted" variant="caption">Optional</AppText> : null}
      </View>
      <Pressable
        accessibilityHint="Opens a calendar"
        accessibilityLabel={`${label}: ${value ? formatIsoDate(value) : 'not set'}`}
        accessibilityRole="button"
        onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.input, error ? styles.inputError : null, pressed && styles.pressed]}
      >
        <AppText tone={value ? 'text' : 'muted'}>{value ? formatIsoDate(value) : placeholder}</AppText>
        <Icon color={colors.textMuted} name="calendar" />
      </Pressable>
      {hint && !error ? <AppText tone="muted" variant="bodySmall">{hint}</AppText> : null}
      {error ? <FormError message={error} /> : null}

      <BottomSheet
        footer={value ? <Button label="Clear date" onPress={() => { onChange(''); setOpen(false); }} variant="ghost" /> : undefined}
        onClose={() => setOpen(false)}
        title={label}
        visible={open}
      >
        <MonthCalendar minDate={minDate} onSelect={(d) => { onChange(d); setOpen(false); }} value={value || undefined} />
      </BottomSheet>
    </View>
  );
}

const useStyles = createStyles((t) => ({
  container: { gap: 6, width: '100%' },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between' },
  input: {
    alignItems: 'center', backgroundColor: t.colors.surface, borderColor: t.colors.borderStrong, borderRadius: t.radii.sm, borderWidth: t.borders.width,
    flexDirection: 'row', justifyContent: 'space-between', minHeight: accessibility.minTouchTarget + 4, paddingHorizontal: t.spacing.md,
  },
  inputError: { borderColor: t.colors.danger, borderWidth: t.borders.strong },
  pressed: { opacity: t.opacity.pressed },
}));

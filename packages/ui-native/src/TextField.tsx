import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';

import { accessibility, borders, colors, palette, radii, spacing, typography } from '@lp/brand';

import { AppText } from './AppText';

export type TextFieldProps = TextInputProps & {
  label: string;
  error?: string;
  hint?: string;
};

/** Labelled text input with an error message announced to screen readers. */
export function TextField({ label, error, hint, style, multiline, ...props }: TextFieldProps) {
  return (
    <View style={styles.container}>
      <AppText nativeID={`${label}-label`} tone="muted" variant="eyebrow">{label.toUpperCase()}</AppText>
      <TextInput
        accessibilityHint={hint}
        accessibilityLabel={label}
        accessibilityLabelledBy={`${label}-label`}
        multiline={multiline}
        placeholderTextColor={palette.taupe}
        selectionColor={colors.accent}
        style={[styles.input, multiline && styles.multiline, error ? styles.inputError : null, style]}
        {...props}
      />
      {hint && !error ? <AppText tone="muted" variant="bodySmall">{hint}</AppText> : null}
      {error ? <AppText accessibilityLiveRegion="polite" accessibilityRole="alert" style={styles.error} variant="bodySmall">{error}</AppText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 6,
    width: '100%',
  },
  input: {
    ...typography.body,
    borderColor: 'rgba(214, 173, 96, 0.45)',
    borderRadius: radii.sm,
    borderWidth: borders.width,
    color: colors.text,
    minHeight: accessibility.minTouchTarget,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
  },
  multiline: {
    minHeight: 120,
    textAlignVertical: 'top',
  },
  inputError: {
    borderColor: '#F2A7A7',
  },
  error: {
    color: '#F2A7A7',
  },
});

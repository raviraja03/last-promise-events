import { useRef, useState } from 'react';
import type React from 'react';
import { Pressable, TextInput, View, type TextInputProps } from 'react-native';

import { accessibility } from '@lp/brand';

import { AppText } from './AppText';
import { FormError } from './Notice';
import { createStyles, useTheme } from './theme';

export type TextFieldProps = TextInputProps & {
  label: string;
  error?: string;
  hint?: string;
  /** Marks the label "Optional" so required fields need no asterisk. */
  optional?: boolean;
};

/** Labelled input (AppInput). Focus, error and disabled states; the error is announced. */
export function TextField({ label, error, hint, optional, style, multiline, onFocus, onBlur, editable = true, ...props }: TextFieldProps) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const id = `${label.replace(/\W+/g, '-')}-label`;
  return (
    <View style={styles.container}>
      {/* Tapping the label focuses the field, as on the web. Hidden from screen readers: the input carries the label. */}
      <Pressable accessible={false} importantForAccessibility="no-hide-descendants" onPress={() => input.current?.focus()} style={styles.labelRow}>
        <AppText nativeID={id} variant="caption">{label}</AppText>
        {optional ? <AppText tone="muted" variant="caption">Optional</AppText> : null}
      </Pressable>
      <TextInput
        accessibilityHint={error ?? hint}
        accessibilityLabel={label}
        accessibilityLabelledBy={id}
        accessibilityState={{ disabled: !editable }}
        editable={editable}
        multiline={multiline}
        onBlur={(e) => { setFocused(false); onBlur?.(e); }}
        onFocus={(e) => { setFocused(true); onFocus?.(e); }}
        placeholderTextColor={colors.textMuted}
        ref={input}
        selectionColor={colors.accent}
        style={[styles.input, multiline && styles.multiline, focused && styles.focused, error ? styles.inputError : null, !editable && styles.disabled, style]}
        {...props}
      />
      {hint && !error ? <AppText tone="muted" variant="bodySmall">{hint}</AppText> : null}
      {error ? <FormError message={error} /> : null}
    </View>
  );
}

const useStyles = createStyles((t) => ({
  container: { gap: 6, width: '100%' },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between' },
  input: {
    ...t.typography.body,
    backgroundColor: t.colors.surface,
    borderColor: t.colors.borderStrong,
    borderRadius: t.radii.sm,
    borderWidth: t.borders.width,
    color: t.colors.text,
    minHeight: accessibility.minTouchTarget + 4,
    paddingHorizontal: t.spacing.md,
    paddingVertical: 12,
  },
  multiline: { minHeight: 120, textAlignVertical: 'top' },
  focused: { borderColor: t.colors.focus, borderWidth: t.borders.strong },
  inputError: { borderColor: t.colors.danger, borderWidth: t.borders.strong },
  disabled: { opacity: t.opacity.disabled },
}));

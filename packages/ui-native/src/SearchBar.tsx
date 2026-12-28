import { Pressable, TextInput, View, type TextInputProps } from 'react-native';

import { accessibility } from '@lp/brand';

import { AppText } from './AppText';
import { Icon } from './Icon';
import { createStyles, useTheme } from './theme';

export type SearchBarProps = Omit<TextInputProps, 'style'> & {
  /** Accessible name; also the placeholder if none is given. */
  label: string;
  /** Renders a button that looks like the search field (for example on Home, opening Explore). */
  onPressAsButton?: () => void;
  onClear?: () => void;
  tone?: 'default' | 'onBand';
};

/** Search input with leading icon and clear control (AppSearchBar). */
export function SearchBar({ label, onPressAsButton, onClear, value, placeholder, tone = 'default', ...props }: SearchBarProps) {
  const styles = useStyles();
  const { colors } = useTheme();
  const shell = [styles.shell, tone === 'onBand' && styles.onBand];
  if (onPressAsButton) {
    return (
      <Pressable accessibilityHint="Opens search" accessibilityLabel={label} accessibilityRole="search" onPress={onPressAsButton} style={({ pressed }) => [...shell, pressed && styles.pressed]}>
        <Icon color={colors.text} name="search" />
        <AppText numberOfLines={1} tone="muted">{placeholder ?? label}</AppText>
      </Pressable>
    );
  }
  return (
    <View style={shell}>
      <Icon color={colors.textMuted} name="search" />
      <TextInput
        accessibilityLabel={label}
        accessibilityRole="search"
        autoCapitalize="none"
        autoCorrect={false}
        clearButtonMode="never"
        placeholder={placeholder ?? label}
        placeholderTextColor={colors.textMuted}
        returnKeyType="search"
        selectionColor={colors.accent}
        style={styles.input}
        value={value}
        {...props}
      />
      {value && onClear ? (
        <Pressable accessibilityLabel="Clear search" accessibilityRole="button" hitSlop={12} onPress={onClear} style={styles.clear}>
          <Icon color={colors.textMuted} name="close" size="sm" />
        </Pressable>
      ) : null}
    </View>
  );
}

const useStyles = createStyles((t) => ({
  shell: {
    alignItems: 'center',
    backgroundColor: t.colors.surface,
    borderColor: t.colors.border,
    borderRadius: t.radii.full,
    borderWidth: t.borders.width,
    boxShadow: t.scheme === 'light' ? '0 2px 12px rgba(8, 8, 8, 0.06)' : 'none',
    flexDirection: 'row',
    gap: t.spacing.sm,
    minHeight: 52,
    paddingHorizontal: t.spacing.md,
    width: '100%',
  },
  onBand: { backgroundColor: t.colors.surface, borderColor: 'transparent' },
  pressed: { opacity: t.opacity.pressed },
  input: { ...t.typography.body, color: t.colors.text, flex: 1, minHeight: accessibility.minTouchTarget, paddingVertical: 0 },
  clear: { alignItems: 'center', height: 32, justifyContent: 'center', width: 32 },
}));

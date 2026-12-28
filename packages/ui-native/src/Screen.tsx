import type { PropsWithChildren, ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets, type Edge } from 'react-native-safe-area-context';

import { createStyles, useTheme } from './theme';

export type ScreenProps = PropsWithChildren<{
  /**
   * Safe-area edges to pad. Defaults to top and bottom. Pass `['top']` inside the tab bar, and
   * `['bottom']` under a native stack header (the header handles the top).
   */
  edges?: readonly Edge[];
  /** `center` centres short content (auth forms); `top` (default) is for content pages. */
  align?: 'center' | 'top';
  /** Pull to refresh. */
  refreshing?: boolean;
  onRefresh?: () => void;
  /** Pinned below the scroll area (primary action, message composer). Keyboard-aware. */
  footer?: ReactNode;
  /** Full-bleed content (for a hero band): removes the horizontal gutter and top padding. */
  bleed?: boolean;
}>;

/** AppScreen: themed background, safe areas, keyboard avoidance, scrolling and pull to refresh. */
export function Screen({ children, edges = ['top', 'bottom'], align = 'top', refreshing, onRefresh, footer, bleed }: ScreenProps) {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  // When the screen doesn't pad the bottom edge itself, the pinned footer must clear the home indicator.
  const footerInset = edges.includes('bottom') ? undefined : { paddingBottom: Math.max(insets.bottom, 8) };
  return (
    <SafeAreaView edges={edges} style={styles.safeArea}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <ScrollView
          contentContainerStyle={[align === 'center' ? styles.centered : styles.top, bleed && styles.bleed]}
          contentInsetAdjustmentBehavior="never"
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled"
          refreshControl={onRefresh ? <RefreshControl colors={[colors.accent]} onRefresh={onRefresh} progressBackgroundColor={colors.surface} refreshing={Boolean(refreshing)} tintColor={colors.accent} /> : undefined}
        >
          <View style={styles.inner}>{children}</View>
        </ScrollView>
        {footer ? <View style={[styles.footer, footerInset]}>{footer}</View> : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const useStyles = createStyles((t) => ({
  flex: { flex: 1 },
  safeArea: { backgroundColor: t.colors.background, flex: 1 },
  centered: { flexGrow: 1, justifyContent: 'center', padding: t.spacing.gutter },
  top: { flexGrow: 1, paddingBottom: t.spacing.xxl, paddingHorizontal: t.spacing.gutter, paddingTop: t.spacing.md },
  bleed: { paddingHorizontal: 0, paddingTop: 0 },
  inner: { alignSelf: 'center', gap: t.spacing.md, maxWidth: t.layout.maxContentWidth, width: '100%' },
  footer: {
    alignItems: 'center',
    backgroundColor: t.colors.background,
    borderTopColor: t.colors.border,
    borderTopWidth: t.borders.width,
    paddingHorizontal: t.spacing.gutter,
    paddingVertical: t.spacing.sm,
  },
}));

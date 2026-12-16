import type { PropsWithChildren, ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

import { colors, spacing } from '@lp/brand';

export type ScreenProps = PropsWithChildren<{
  /**
   * Safe-area edges to pad. Defaults to top and bottom; pass `['top']` on screens inside a tab
   * bar that already handles the bottom inset.
   */
  edges?: readonly Edge[];
  /** `center` (default) centres short content such as Welcome; `top` is for content pages. */
  align?: 'center' | 'top';
  /** Pull to refresh (content pages). */
  refreshing?: boolean;
  onRefresh?: () => void;
  /** Pinned below the scroll area (for example a primary action or message composer). */
  footer?: ReactNode;
}>;

/** Full-screen brand background with safe-area padding, keyboard avoidance and scrolling. */
export function Screen({ children, edges = ['top', 'bottom'], align = 'center', refreshing, onRefresh, footer }: ScreenProps) {
  return (
    <SafeAreaView edges={edges} style={styles.safeArea}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <ScrollView
          contentContainerStyle={align === 'center' ? styles.content : styles.topContent}
          keyboardShouldPersistTaps="handled"
          refreshControl={onRefresh ? <RefreshControl onRefresh={onRefresh} refreshing={Boolean(refreshing)} tintColor={colors.accent} /> : undefined}
        >
          {children}
        </ScrollView>
        {footer ? <View style={styles.footer}>{footer}</View> : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  safeArea: {
    backgroundColor: colors.background,
    flex: 1,
  },
  content: {
    alignItems: 'center',
    flex: 1,
    flexGrow: 1,
    justifyContent: 'center',
    width: '100%',
  },
  topContent: {
    flexGrow: 1,
    gap: spacing.md,
    paddingBottom: spacing.xl,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    width: '100%',
  },
  footer: {
    borderTopColor: 'rgba(214, 173, 96, 0.25)',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
});

import { useEffect, useMemo, useState, type PropsWithChildren, type ReactNode } from 'react';
import { Animated, Easing, Modal, PanResponder, Pressable, ScrollView, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { durations } from '@lp/brand';

import { AppText } from './AppText';
import { IconButton } from './IconButton';
import { createStyles } from './theme';

export type BottomSheetProps = PropsWithChildren<{
  visible: boolean;
  onClose: () => void;
  title?: string;
  /** Pinned actions below the content. */
  footer?: ReactNode;
}>;

/**
 * Modal bottom sheet (AppBottomSheet). Drag the handle down, tap the scrim, press the close button
 * or the Android back button to dismiss. Slides in unless "reduce motion" is on.
 */
export function BottomSheet({ visible, onClose, title, footer, children }: BottomSheetProps) {
  const styles = useStyles();
  const reduced = useReducedMotion();
  const insets = useSafeAreaInsets();
  const [translateY] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!visible) return;
    if (reduced) { translateY.setValue(0); return; }
    translateY.setValue(400);
    Animated.timing(translateY, { duration: durations.base, easing: Easing.out(Easing.cubic), toValue: 0, useNativeDriver: true }).start();
  }, [visible, reduced, translateY]);

  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => g.dy > 6 && Math.abs(g.dy) > Math.abs(g.dx),
    onPanResponderMove: (_, g) => translateY.setValue(Math.max(0, g.dy)),
    onPanResponderRelease: (_, g) => {
      if (g.dy > 120 || g.vy > 1.2) onClose();
      else Animated.spring(translateY, { toValue: 0, useNativeDriver: true }).start();
    },
  }), [onClose, translateY]);

  return (
    <Modal animationType={reduced ? 'none' : 'fade'} navigationBarTranslucent onRequestClose={onClose} statusBarTranslucent transparent visible={visible}>
      <View style={styles.root}>
        <Pressable accessibilityLabel="Close" accessibilityRole="button" onPress={onClose} style={styles.scrim} />
        <Animated.View accessibilityViewIsModal style={[styles.sheet, { paddingBottom: insets.bottom + 12, transform: [{ translateY }] }]}>
          <View {...pan.panHandlers} style={styles.handleArea}>
            <View style={styles.handle} />
          </View>
          {title ? (
            <View style={styles.header}>
              <AppText accessibilityRole="header" style={styles.title} variant="headline">{title}</AppText>
              <IconButton icon="close" label="Close" onPress={onClose} variant="tonal" />
            </View>
          ) : null}
          <ScrollView bounces={false} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">{children}</ScrollView>
          {footer ? <View style={styles.footer}>{footer}</View> : null}
        </Animated.View>
      </View>
    </Modal>
  );
}

const useStyles = createStyles((t) => ({
  root: { flex: 1, justifyContent: 'flex-end' },
  scrim: { backgroundColor: t.colors.scrim, bottom: 0, left: 0, position: 'absolute', right: 0, top: 0 },
  sheet: {
    alignSelf: 'center',
    backgroundColor: t.colors.background,
    borderTopLeftRadius: t.radii.lg,
    borderTopRightRadius: t.radii.lg,
    boxShadow: t.elevation.overlay,
    maxHeight: '88%',
    maxWidth: t.layout.maxContentWidth,
    width: '100%',
  },
  handleArea: { alignItems: 'center', paddingBottom: t.spacing.xs, paddingTop: t.spacing.sm },
  handle: { backgroundColor: t.colors.borderStrong, borderRadius: t.radii.full, height: 4, opacity: 0.5, width: 40 },
  header: { alignItems: 'center', flexDirection: 'row', gap: t.spacing.sm, paddingHorizontal: t.spacing.gutter },
  title: { flex: 1 },
  content: { gap: t.spacing.md, paddingHorizontal: t.spacing.gutter, paddingVertical: t.spacing.md },
  footer: { gap: t.spacing.sm, paddingHorizontal: t.spacing.gutter, paddingTop: t.spacing.sm },
}));

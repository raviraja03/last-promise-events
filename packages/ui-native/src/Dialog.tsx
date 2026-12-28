import type { PropsWithChildren, ReactNode } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { AppText } from './AppText';
import { createStyles } from './theme';

/** Centred modal for short decisions that need more than a native alert (AppModal). */
export function Dialog({ visible, onClose, title, message, actions, children }: PropsWithChildren<{ visible: boolean; onClose: () => void; title: string; message?: string; actions?: ReactNode }>) {
  const styles = useStyles();
  const reduced = useReducedMotion();
  return (
    <Modal animationType={reduced ? 'none' : 'fade'} navigationBarTranslucent onRequestClose={onClose} statusBarTranslucent transparent visible={visible}>
      <View style={styles.root}>
        <Pressable accessibilityLabel="Close" accessibilityRole="button" onPress={onClose} style={styles.scrim} />
        <View accessibilityViewIsModal style={styles.card}>
          <AppText accessibilityRole="header" variant="headline">{title}</AppText>
          {message ? <AppText tone="muted" variant="bodySmall">{message}</AppText> : null}
          {children}
          {actions ? <View style={styles.actions}>{actions}</View> : null}
        </View>
      </View>
    </Modal>
  );
}

const useStyles = createStyles((t) => ({
  root: { alignItems: 'center', flex: 1, justifyContent: 'center', padding: t.spacing.lg },
  scrim: { backgroundColor: t.colors.scrim, bottom: 0, left: 0, position: 'absolute', right: 0, top: 0 },
  card: { backgroundColor: t.colors.background, borderRadius: t.radii.lg, boxShadow: t.elevation.overlay, gap: t.spacing.md, maxWidth: 420, padding: t.spacing.lg, width: '100%' },
  actions: { gap: t.spacing.sm, marginTop: t.spacing.sm },
}));

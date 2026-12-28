import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type PropsWithChildren } from 'react';
import { AccessibilityInfo, Animated, Pressable, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { durations } from '@lp/brand';

import { AppText } from './AppText';
import { haptics } from './haptics';
import { Icon } from './Icon';
import { createStyles, useTheme } from './theme';

type ToastTone = 'success' | 'info' | 'error';
type Toast = { id: number; message: string; tone: ToastTone };
type ToastApi = { show: (message: string, tone?: ToastTone) => void };

const ToastContext = createContext<ToastApi>({ show: () => undefined });

/** Brief confirmation after an action ("Enquiry sent"). Announced to screen readers. */
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: PropsWithChildren) {
  const [toast, setToast] = useState<Toast | null>(null);
  const next = useRef(0);
  const show = useCallback((message: string, tone: ToastTone = 'success') => {
    if (tone === 'success') haptics.success(); else if (tone === 'error') haptics.error();
    AccessibilityInfo.announceForAccessibility(message);
    setToast({ id: ++next.current, message, tone });
  }, []);
  const api = useMemo(() => ({ show }), [show]);
  return (
    <ToastContext.Provider value={api}>
      {children}
      {toast ? <ToastView key={toast.id} onDone={() => setToast(null)} toast={toast} /> : null}
    </ToastContext.Provider>
  );
}

function ToastView({ toast, onDone }: { toast: Toast; onDone: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const [opacity] = useState(() => new Animated.Value(reduced ? 1 : 0));
  useEffect(() => {
    if (!reduced) Animated.timing(opacity, { duration: durations.fast, toValue: 1, useNativeDriver: true }).start();
    const timer = setTimeout(onDone, toast.tone === 'error' ? 5000 : 3200);
    return () => clearTimeout(timer);
  }, [onDone, opacity, reduced, toast.tone]);
  const icon = toast.tone === 'success' ? 'check' : toast.tone === 'error' ? 'warning' : 'info';
  return (
    <View pointerEvents="box-none" style={[styles.host, { top: insets.top + 8 }]}>
      <Animated.View style={{ opacity }}>
        <Pressable accessibilityHint="Dismisses the message" accessibilityRole="alert" onPress={onDone} style={styles.toast}>
          <Icon color={toast.tone === 'error' ? colors.danger : colors.accentOnBand} name={icon} size="sm" />
          <AppText style={styles.text} tone="onBand" variant="bodySmall">{toast.message}</AppText>
        </Pressable>
      </Animated.View>
    </View>
  );
}

const useStyles = createStyles((t) => ({
  host: { alignItems: 'center', left: t.spacing.gutter, position: 'absolute', right: t.spacing.gutter },
  toast: {
    alignItems: 'center', backgroundColor: t.colors.band, borderRadius: t.radii.md, boxShadow: t.elevation.raised,
    flexDirection: 'row', gap: t.spacing.sm, maxWidth: t.layout.maxContentWidth, paddingHorizontal: t.spacing.md, paddingVertical: 12,
  },
  text: { flexShrink: 1 },
}));

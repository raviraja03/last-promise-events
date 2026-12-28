import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';

/**
 * Haptic feedback, used sparingly: selection changes, confirmed outcomes and destructive warnings.
 * Never required to understand the result (there is always a visual change too). Failures are
 * ignored because haptics are unavailable on some devices.
 */
const run = (fn: () => Promise<void>) => { if (Platform.OS !== 'web') fn().catch(() => undefined); };

export const haptics = {
  selection: () => run(() => Haptics.selectionAsync()),
  light: () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  success: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  warning: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
  error: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)),
};

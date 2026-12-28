import { useCallback } from 'react';
import { useFocusEffect } from 'expo-router';
import { setStatusBarStyle } from 'expo-status-bar';

import { useTheme } from '@lp/ui-native';

/**
 * Screens that open with the charcoal brand band (Home, Welcome) need light status-bar icons in
 * the light theme. Restores the theme default when the screen loses focus.
 */
export function useBandStatusBar() {
  const { scheme } = useTheme();
  useFocusEffect(useCallback(() => {
    setStatusBarStyle('light', true);
    return () => setStatusBarStyle(scheme === 'dark' ? 'light' : 'dark', true);
  }, [scheme]));
}

import { useMemo } from 'react';

import { fontFamilies } from '@lp/brand';
import { useTheme } from '@lp/ui-native';

/** Native stack header styling for detail screens (AppHeader), following the active theme. */
export function useHeaderOptions() {
  const { colors } = useTheme();
  return useMemo(() => ({
    headerShown: true,
    headerStyle: { backgroundColor: colors.background },
    headerTintColor: colors.text,
    headerTitleStyle: { color: colors.text, fontFamily: fontFamilies.semibold, fontSize: 17 },
    headerShadowVisible: false,
    headerBackButtonDisplayMode: 'minimal' as const,
    headerBackTitle: 'Back',
    contentStyle: { backgroundColor: colors.background },
  }), [colors]);
}

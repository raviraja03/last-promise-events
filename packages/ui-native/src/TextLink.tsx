import { Pressable, type PressableProps } from 'react-native';

import { accessibility } from '@lp/brand';

import { AppText } from './AppText';

/** Inline text action ("Forgot password?", "See all"). Works as an expo-router `<Link asChild>` child. */
export function TextLink({ label, accessibilityRole = 'link', ...props }: Omit<PressableProps, 'children'> & { label: string }) {
  return (
    <Pressable accessibilityRole={accessibilityRole} hitSlop={8} style={{ justifyContent: 'center', minHeight: accessibility.minTouchTarget - 16 }} {...props}>
      <AppText tone="accent" variant="label">{label}</AppText>
    </Pressable>
  );
}

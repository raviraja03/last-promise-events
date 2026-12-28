import { Pressable, type PressableProps } from 'react-native';

import { AppText, type TextTone } from './AppText';
import { Icon, type IconName } from './Icon';
import { useTheme } from './theme';

/** Inline text action ("Forgot password?", "See all"). Works as an expo-router `<Link asChild>` child. */
export function TextLink({ label, icon, tone = 'accent', center, accessibilityRole = 'link', style: _ignored, ...props }: Omit<PressableProps, 'children'> & { label: string; icon?: IconName; tone?: TextTone; center?: boolean }) {
  const { colors } = useTheme();
  return (
    <Pressable
      {...props}
      accessibilityRole={accessibilityRole}
      hitSlop={10}
      // Own style only: expo-router's <Link asChild> passes a style that would replace this one.
      style={({ pressed }) => ({ alignItems: 'center', alignSelf: center ? 'center' : 'flex-start', flexDirection: 'row', flexShrink: 0, gap: 4, minHeight: 32, opacity: pressed ? 0.6 : 1 })}
    >
      <AppText tone={tone} variant="label">{label}</AppText>
      {icon ? <Icon color={tone === 'accent' ? colors.accent : colors.text} name={icon} size="sm" /> : null}
    </Pressable>
  );
}

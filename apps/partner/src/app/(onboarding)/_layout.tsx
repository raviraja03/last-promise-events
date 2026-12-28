import { Stack } from 'expo-router';

import { TextLink } from '@lp/ui-native';

import { useSessionActions } from '@/features/auth/api/session';
import { useHeaderOptions } from '@/shared/ui/headerOptions';

export default function OnboardingLayout() {
  const headerOptions = useHeaderOptions();
  const { signOut } = useSessionActions();
  return (
    <Stack screenOptions={{ ...headerOptions, title: '', headerRight: () => <TextLink accessibilityRole="button" label="Sign out" onPress={() => void signOut()} /> }} />
  );
}

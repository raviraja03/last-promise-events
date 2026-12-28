import { Stack } from 'expo-router';

import { useHeaderOptions } from '@/shared/ui/headerOptions';

export default function AuthLayout() {
  const headerOptions = useHeaderOptions();
  return (
    <Stack screenOptions={{ ...headerOptions, title: '' }}>
      <Stack.Screen name="welcome" options={{ headerShown: false }} />
    </Stack>
  );
}

import { Stack } from 'expo-router';

import { headerOptions } from '@/shared/ui/headerOptions';

export default function AuthLayout() {
  return (
    <Stack screenOptions={{ ...headerOptions, title: '' }}>
      <Stack.Screen name="welcome" options={{ headerShown: false }} />
    </Stack>
  );
}

import { Stack } from 'expo-router';

import { useHeaderOptions } from '@/shared/ui/headerOptions';

export default function BusinessLayout() {
  const headerOptions = useHeaderOptions();
  return (
    <Stack screenOptions={{ ...headerOptions, title: '' }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="leads/[id]" options={{ title: 'Lead' }} />
      <Stack.Screen name="quotations/new" options={{ title: 'New quotation' }} />
      <Stack.Screen name="quotations/edit/[id]" options={{ title: 'Edit quotation' }} />
      <Stack.Screen name="quotations/[id]" options={{ title: 'Quotation' }} />
      <Stack.Screen name="bookings/[id]" options={{ title: 'Booking' }} />
      <Stack.Screen name="notifications" options={{ title: 'Notifications' }} />
      <Stack.Screen name="profile/edit" options={{ title: 'Business profile' }} />
      <Stack.Screen name="verification" options={{ title: 'Verification' }} />
      <Stack.Screen name="services/index" options={{ title: 'Services' }} />
      <Stack.Screen name="services/new" options={{ title: 'New service' }} />
      <Stack.Screen name="services/[id]" options={{ title: 'Edit service' }} />
    </Stack>
  );
}

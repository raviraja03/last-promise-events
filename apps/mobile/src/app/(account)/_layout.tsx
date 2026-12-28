import { Stack } from 'expo-router';

import { useHeaderOptions } from '@/shared/ui/headerOptions';

export default function AccountLayout() {
  const headerOptions = useHeaderOptions();
  return (
    <Stack screenOptions={{ ...headerOptions, title: '' }}>
      <Stack.Screen name="event/new" options={{ title: 'New event' }} />
      <Stack.Screen name="event/edit/[id]" options={{ title: 'Edit event' }} />
      <Stack.Screen name="enquire/[slug]" options={{ title: 'Request a quotation' }} />
      <Stack.Screen name="notifications" options={{ title: 'Notifications' }} />
      <Stack.Screen name="account/edit" options={{ title: 'Edit profile' }} />
      <Stack.Screen name="account/saved" options={{ title: 'Saved vendors' }} />
      <Stack.Screen name="account/password" options={{ title: 'Change password' }} />
      <Stack.Screen name="account/delete" options={{ title: 'Delete account' }} />
      <Stack.Screen name="review/[bookingId]" options={{ title: 'Write a review' }} />
      <Stack.Screen name="enquiry/[id]" options={{ title: 'Enquiry' }} />
      <Stack.Screen name="quotation/[id]" options={{ title: 'Quotation' }} />
      <Stack.Screen name="booking/[id]" options={{ title: 'Booking' }} />
    </Stack>
  );
}

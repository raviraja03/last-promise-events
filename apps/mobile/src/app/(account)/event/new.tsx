import { router, useLocalSearchParams } from 'expo-router';

import { Screen } from '@lp/ui-native';

import { useSaveEvent } from '@/features/events/api';
import { EventForm } from '@/features/events/EventForm';

/** `?returnTo=<vendor slug>` sends the user back to the enquiry form after creating the event. */
export default function NewEventScreen() {
  const { returnTo } = useLocalSearchParams<{ returnTo?: string }>();
  const save = useSaveEvent();
  return (
    <Screen align="top" edges={['bottom']}>
      <EventForm onSubmit={async (input) => {
        const event = await save.mutateAsync(input);
        if (returnTo) router.back();
        else router.replace({ pathname: '/event/[id]', params: { id: event.id } });
      }} submitLabel="Create event" />
    </Screen>
  );
}

import { router, useLocalSearchParams } from 'expo-router';

import { Screen, useToast } from '@lp/ui-native';

import { useSaveEvent } from '@/features/events/api';
import { EventForm } from '@/features/events/components/EventForm';

/**
 * `?returnTo=<vendor slug>` sends the user back to the enquiry form after creating the event.
 * `?eventType=` pre-fills the type (occasion tiles on Home).
 */
export function NewEventScreen() {
  const { returnTo, eventType } = useLocalSearchParams<{ returnTo?: string; eventType?: string }>();
  const toast = useToast();
  const save = useSaveEvent();
  return (
    <Screen edges={['bottom']}>
      <EventForm defaultEventType={eventType} onSubmit={async (input) => {
        const event = await save.mutateAsync(input);
        toast.show('Event created');
        if (returnTo) router.back();
        else router.replace({ pathname: '/event/[id]', params: { id: event.id } });
      }} submitLabel="Create event" />
    </Screen>
  );
}

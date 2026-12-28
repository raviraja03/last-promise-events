import { router, useLocalSearchParams } from 'expo-router';

import { Screen, useToast } from '@lp/ui-native';

import { useEvent, useSaveEvent } from '@/features/events/api';
import { EventForm } from '@/features/events/components/EventForm';
import { QueryView } from '@/shared/ui/QueryView';

export function EditEventScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const event = useEvent(id);
  const save = useSaveEvent(id);
  const toast = useToast();
  return (
    <Screen edges={['bottom']}>
      <QueryView query={event}>
        {(e) => <EventForm initial={e} onSubmit={async (input) => { await save.mutateAsync(input); toast.show('Changes saved'); router.back(); }} submitLabel="Save changes" />}
      </QueryView>
    </Screen>
  );
}

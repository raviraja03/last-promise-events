import { Alert } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { ListRow, Notice, Screen, useToast } from '@lp/ui-native';

import { useCategories } from '@/features/business/api';
import { useArchiveService, useSaveService, useServices } from '@/features/services/api';
import { ServiceForm } from '@/features/services/components/ServiceForm';
import { errorMessage } from '@/shared/api/apiClient';
import { QueryView } from '@/shared/ui/QueryView';

export function EditServiceScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const categories = useCategories();
  const services = useServices();
  const save = useSaveService(id);
  const archive = useArchiveService(id);
  const toast = useToast();

  const confirmRemove = () => Alert.alert('Remove this service?', 'Customers no longer see it. Existing leads and quotations are not affected.', [
    { text: 'Keep it', style: 'cancel' },
    { text: 'Remove', style: 'destructive', onPress: () => archive.mutate(undefined, { onSuccess: () => { toast.show('Service removed', 'info'); router.back(); }, onError: (e) => toast.show(errorMessage(e), 'error') }) },
  ]);

  return (
    <Screen edges={['bottom']}>
      <QueryView query={categories}>
        {(items) => (
          <QueryView loadingLabel="Loading service" query={services}>
            {(list) => {
              const service = list.find((s) => s.id === id);
              if (!service) return <Notice message="This service was removed." />;
              return (
                <>
                  <ServiceForm categories={items} initial={service} onSubmit={async (input) => { await save.mutateAsync(input); toast.show('Service saved'); router.back(); }} />
                  <ListRow destructive icon="trash" onPress={confirmRemove} title="Remove this service" />
                </>
              );
            }}
          </QueryView>
        )}
      </QueryView>
    </Screen>
  );
}

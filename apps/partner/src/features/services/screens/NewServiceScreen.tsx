import { router } from 'expo-router';

import { Screen, useToast } from '@lp/ui-native';

import { useBusiness, useCategories } from '@/features/business/api';
import { useSaveService } from '@/features/services/api';
import { ServiceForm } from '@/features/services/components/ServiceForm';
import { QueryView } from '@/shared/ui/QueryView';

export function NewServiceScreen() {
  const categories = useCategories();
  const business = useBusiness();
  const save = useSaveService();
  const toast = useToast();
  return (
    <Screen edges={['bottom']}>
      <QueryView query={categories}>
        {(items) => (
          <QueryView query={business}>
            {(b) => <ServiceForm categories={items} defaultCategoryId={b.primaryCategory.id} onSubmit={async (input) => { await save.mutateAsync(input); toast.show('Service added'); router.back(); }} />}
          </QueryView>
        )}
      </QueryView>
    </Screen>
  );
}

import { router } from 'expo-router';

import { Screen, useToast } from '@lp/ui-native';

import { useBusiness, useCategories, useUpdateBusiness } from '@/features/business/api';
import { BusinessForm } from '@/features/business/components/BusinessForm';
import { QueryView } from '@/shared/ui/QueryView';

export function EditBusinessScreen() {
  const business = useBusiness();
  const categories = useCategories();
  const update = useUpdateBusiness();
  const toast = useToast();
  return (
    <Screen edges={['bottom']}>
      <QueryView query={categories}>
        {(items) => (
          <QueryView loadingLabel="Loading your profile" query={business}>
            {(b) => (
              <BusinessForm
                categories={items}
                initial={b}
                onSubmit={async (v) => {
                  await update.mutateAsync({ ...v, contactEmail: v.contactEmail || undefined });
                  toast.show('Profile saved');
                  router.back();
                }}
                submitLabel="Save"
              />
            )}
          </QueryView>
        )}
      </QueryView>
    </Screen>
  );
}

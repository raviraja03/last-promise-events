import { BusinessForm } from '@/features/business/components/BusinessForm';
import { useCategories, useCreateBusiness } from '@/features/business/api';
import { FormScreen } from '@/features/auth/screens/FormScreen';
import { QueryView } from '@/shared/ui/QueryView';

/** Saving adds a membership to `/me`; the root guards then open the main app. */
export function NewBusinessScreen() {
  const categories = useCategories();
  const create = useCreateBusiness();
  return (
    <FormScreen eyebrow="Set up" title="Add your business" intro="Customers see these details once LAST PROMISE has verified you. You can change them later.">
      <QueryView loadingLabel="Loading categories" query={categories}>
        {(items) => (
          <BusinessForm
            categories={items}
            onSubmit={(v) => create.mutateAsync({ ...v, contactEmail: v.contactEmail || undefined, contactPhone: v.contactPhone || undefined })}
            submitLabel="Create business"
          />
        )}
      </QueryView>
    </FormScreen>
  );
}

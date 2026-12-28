import { router, useLocalSearchParams } from 'expo-router';

import { Notice, Screen, SkeletonList } from '@lp/ui-native';

import { useQuotation, useSaveQuotation } from '@/features/quotations/api';
import { QuotationForm } from '@/features/quotations/components/QuotationForm';
import { useServices } from '@/features/services/api';
import { QueryView } from '@/shared/ui/QueryView';

export function EditQuotationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const quotation = useQuotation(id);
  const services = useServices();
  const save = useSaveQuotation(id);
  return (
    <Screen edges={['bottom']}>
      <QueryView loadingLabel="Loading quotation" query={quotation}>
        {(q) => q.status !== 'DRAFT' ? <Notice message="Only drafts can be edited. Create a new version instead." tone="warning" />
          : services.isPending ? <SkeletonList count={2} label="Preparing the form" />
          : <QuotationForm initial={q} leadId={q.enquiryId} onSubmit={async (input) => { await save.mutateAsync(input); router.back(); }} services={services.data ?? []} />}
      </QueryView>
    </Screen>
  );
}

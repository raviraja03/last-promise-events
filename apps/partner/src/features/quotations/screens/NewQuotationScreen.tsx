import { router, useLocalSearchParams } from 'expo-router';

import { AppText, Screen, SkeletonList } from '@lp/ui-native';

import { useLead } from '@/features/leads/api';
import { useQuotation, useSaveQuotation } from '@/features/quotations/api';
import { QuotationForm } from '@/features/quotations/components/QuotationForm';
import { useServices } from '@/features/services/api';
import { formatDate } from '@/shared/format';
import { QueryView } from '@/shared/ui/QueryView';

/** `reviseId` starts from an earlier version, which stays unchanged. */
export function NewQuotationScreen() {
  const { leadId, reviseId } = useLocalSearchParams<{ leadId: string; reviseId?: string }>();
  const lead = useLead(leadId);
  const previous = useQuotation(reviseId);
  const services = useServices();
  const save = useSaveQuotation();
  return (
    <Screen edges={['bottom']}>
      <QueryView loadingLabel="Loading lead" query={lead}>
        {(l) => (
          <>
            <AppText tone="muted">For {l.consumer.firstName} · {l.event.title} · {formatDate(l.event.eventDate)}</AppText>
            {services.isPending || (reviseId && previous.isPending) ? <SkeletonList count={2} label="Preparing the form" /> : (
              <QuotationForm
                initial={previous.data}
                leadId={l.id}
                onSubmit={async (input) => {
                  const quotation = await save.mutateAsync(input);
                  router.replace({ pathname: '/quotations/[id]', params: { id: quotation.id } });
                }}
                services={services.data ?? []}
              />
            )}
          </>
        )}
      </QueryView>
    </Screen>
  );
}

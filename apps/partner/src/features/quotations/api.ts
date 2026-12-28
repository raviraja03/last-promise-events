import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { QuotationInput, QuotationView } from '@lp/contracts';

import { businessKey, useBusinessId, useInvalidateBusiness } from '@/features/business/api';
import { api } from '@/shared/api/apiClient';

export function useQuotation(quotationId: string | undefined) {
  const id = useBusinessId();
  return useQuery({ queryKey: businessKey(id, 'quotation', quotationId), queryFn: () => api.get<QuotationView>(`/businesses/${id}/quotations/${quotationId}`), enabled: Boolean(id && quotationId) });
}

/** Creates a draft, or replaces an existing one. The customer sees nothing until it is sent. */
export function useSaveQuotation(quotationId?: string) {
  const id = useBusinessId();
  const queryClient = useQueryClient();
  const invalidate = useInvalidateBusiness();
  return useMutation({
    mutationFn: (input: QuotationInput) => (quotationId ? api.patch<QuotationView>(`/businesses/${id}/quotations/${quotationId}`, input) : api.post<QuotationView>(`/businesses/${id}/quotations`, input)),
    onSuccess: (quotation) => {
      queryClient.setQueryData(businessKey(id, 'quotation', quotation.id), quotation);
      return invalidate();
    },
  });
}

export function useQuotationAction(quotationId: string, action: 'send' | 'withdraw') {
  const id = useBusinessId();
  const invalidate = useInvalidateBusiness();
  return useMutation({ mutationFn: () => api.post<QuotationView>(`/businesses/${id}/quotations/${quotationId}/${action}`), onSuccess: invalidate });
}

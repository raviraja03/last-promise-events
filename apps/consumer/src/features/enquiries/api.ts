import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { CreateEnquiryInput, EnquiryView, Page, QuotationView } from '@lp/contracts';

import { api } from '@/shared/api/apiClient';

export const useEnquiries = (enabled = true) => useQuery({ queryKey: ['enquiries'], queryFn: () => api.get<Page<EnquiryView>>('/enquiries', { limit: 50 }).then((r) => r.items), enabled });
export const useEnquiry = (id: string) => useQuery({ queryKey: ['enquiry', id], queryFn: () => api.get<EnquiryView>(`/enquiries/${id}`) });
export const useQuotation = (id: string) => useQuery({ queryKey: ['quotation', id], queryFn: () => api.get<QuotationView>(`/quotations/${id}`) });

/** The Idempotency-Key is created once per form so a retried submit cannot create a duplicate. */
export function useSendEnquiry(idempotencyKey: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateEnquiryInput) => api.post<EnquiryView>('/enquiries', input, { 'Idempotency-Key': idempotencyKey }),
    onSuccess: (enquiry) => Promise.all([
      queryClient.invalidateQueries({ queryKey: ['enquiries'] }),
      queryClient.invalidateQueries({ queryKey: ['events'] }),
      queryClient.invalidateQueries({ queryKey: ['conversations'] }),
      queryClient.invalidateQueries({ queryKey: ['vendor', enquiry.business.slug] }),
    ]),
  });
}

function useInvalidateMarketplace() {
  const queryClient = useQueryClient();
  return () => Promise.all(['enquiries', 'enquiry', 'quotation', 'bookings', 'booking', 'events', 'event', 'conversations', 'messages'].map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
}

export function useWithdrawEnquiry(id: string) {
  const invalidate = useInvalidateMarketplace();
  return useMutation({ mutationFn: (reason?: string) => api.post<EnquiryView>(`/enquiries/${id}/withdraw`, reason ? { reason } : {}), onSuccess: invalidate });
}

export function useRespondToQuotation(id: string) {
  const invalidate = useInvalidateMarketplace();
  return {
    accept: useMutation({ mutationFn: () => api.post<{ id: string }>(`/quotations/${id}/accept`), onSuccess: invalidate }),
    decline: useMutation({ mutationFn: (reason?: string) => api.post(`/quotations/${id}/decline`, reason ? { reason } : {}), onSuccess: invalidate }),
  };
}

export { useInvalidateMarketplace };

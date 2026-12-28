import { useEffect } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { EnquiryView, Page } from '@lp/contracts';

import { businessKey, useBusinessId, useInvalidateBusiness } from '@/features/business/api';
import { api } from '@/shared/api/apiClient';

export function useLeads(filter: 'open' | 'all') {
  const id = useBusinessId();
  return useInfiniteQuery({
    queryKey: businessKey(id, 'leads', filter),
    queryFn: ({ pageParam }) => api.get<Page<EnquiryView>>(`/businesses/${id}/enquiries`, { open: filter === 'open' ? 'true' : undefined, cursor: pageParam, limit: 20 }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: Boolean(id),
  });
}

/** Opening a new lead marks it as viewed on the server, so the list and counts are refreshed. */
export function useLead(leadId: string) {
  const id = useBusinessId();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: businessKey(id, 'lead', leadId), queryFn: () => api.get<EnquiryView>(`/businesses/${id}/enquiries/${leadId}`), enabled: Boolean(id && leadId) });
  const status = query.data?.status;
  useEffect(() => {
    if (status !== 'VIEWED') return;
    void queryClient.invalidateQueries({ queryKey: businessKey(id, 'leads') });
    void queryClient.invalidateQueries({ queryKey: businessKey(id, 'dashboard') });
  }, [id, queryClient, status]);
  return query;
}

export function useDeclineLead(leadId: string) {
  const id = useBusinessId();
  const invalidate = useInvalidateBusiness();
  return useMutation({ mutationFn: (reason: string) => api.post<EnquiryView>(`/businesses/${id}/enquiries/${leadId}/decline`, { reason }), onSuccess: invalidate });
}

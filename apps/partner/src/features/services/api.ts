import { useMutation, useQuery } from '@tanstack/react-query';

import type { ServiceInput, VendorServiceView } from '@lp/contracts';

import { businessKey, useBusinessId, useInvalidateBusiness } from '@/features/business/api';
import { api } from '@/shared/api/apiClient';

export function useServices() {
  const id = useBusinessId();
  return useQuery({ queryKey: businessKey(id, 'services'), queryFn: () => api.get<{ items: VendorServiceView[] }>(`/businesses/${id}/services`).then((r) => r.items), enabled: Boolean(id) });
}

export function useSaveService(serviceId?: string) {
  const id = useBusinessId();
  const invalidate = useInvalidateBusiness();
  return useMutation({
    mutationFn: (input: ServiceInput) => (serviceId ? api.patch<VendorServiceView>(`/businesses/${id}/services/${serviceId}`, input) : api.post<VendorServiceView>(`/businesses/${id}/services`, input)),
    onSuccess: invalidate,
  });
}

export function useArchiveService(serviceId: string) {
  const id = useBusinessId();
  const invalidate = useInvalidateBusiness();
  return useMutation({ mutationFn: () => api.delete(`/businesses/${id}/services/${serviceId}`), onSuccess: invalidate });
}

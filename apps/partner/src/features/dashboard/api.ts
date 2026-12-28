import { useQuery } from '@tanstack/react-query';

import type { DashboardView } from '@lp/contracts';

import { businessKey, useBusinessId } from '@/features/business/api';
import { api } from '@/shared/api/apiClient';

/** Counts for the overview and tab badges. Polled while push notifications are not configured. */
export function useDashboard() {
  const id = useBusinessId();
  return useQuery({ queryKey: businessKey(id, 'dashboard'), queryFn: () => api.get<DashboardView>(`/businesses/${id}/dashboard`), enabled: Boolean(id), refetchInterval: 60_000 });
}

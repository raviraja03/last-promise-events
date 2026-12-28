import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { Category, Page, VendorCard, VendorDetail } from '@lp/contracts';

import { api } from '@/shared/api/apiClient';

export type VendorFilters = { q?: string; category?: string; city?: string };

export const useCategories = () => useQuery({ queryKey: ['categories'], queryFn: () => api.get<{ items: Category[] }>('/categories').then((r) => r.items), staleTime: 10 * 60_000 });

export function useVendorSearch(filters: VendorFilters) {
  return useInfiniteQuery({
    queryKey: ['vendors', filters],
    queryFn: ({ pageParam }) => api.get<Page<VendorCard>>('/vendors', { ...filters, cursor: pageParam, limit: 20 }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

export const vendorKey = (slug: string) => ['vendor', slug] as const;
export const useVendor = (slug: string) => useQuery({ queryKey: vendorKey(slug), queryFn: () => api.get<VendorDetail>(`/vendors/${encodeURIComponent(slug)}`) });

export const useSavedVendors = (enabled: boolean) => useQuery({ queryKey: ['saved'], queryFn: () => api.get<Page<VendorCard>>('/me/saved-businesses', { limit: 50 }).then((r) => r.items), enabled });

export function useToggleSaved(slug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ businessId, saved }: { businessId: string; saved: boolean }) => (saved ? api.delete(`/me/saved-businesses/${businessId}`) : api.put(`/me/saved-businesses/${businessId}`)),
    onMutate: ({ saved }) => queryClient.setQueryData<VendorDetail>(vendorKey(slug), (v) => (v ? { ...v, saved: !saved } : v)),
    onSettled: () => Promise.all([queryClient.invalidateQueries({ queryKey: vendorKey(slug) }), queryClient.invalidateQueries({ queryKey: ['saved'] })]),
  });
}

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { BusinessView, Category, CreateBusinessInput, UpdateBusinessInput, VerificationView } from '@lp/contracts';

import { meKey, useMe } from '@/features/auth/api/me';
import { api } from '@/shared/api/apiClient';
import { useSelectedBusiness } from '@/shared/session/useSelectedBusiness';

/** The membership being worked in: the switcher's choice if still valid, otherwise the first. */
export function useMembership() {
  const memberships = useMe().data?.memberships ?? [];
  const selected = useSelectedBusiness((state) => state.businessId);
  return memberships.find((m) => m.businessId === selected) ?? memberships[0];
}

/** Id for API paths and query keys. Empty only while signing out, when business queries are off. */
export const useBusinessId = () => useMembership()?.businessId ?? '';

/** Hides actions the role does not allow. The server enforces the same permissions. */
export function useCan(permission: 'business.edit' | 'services.manage' | 'quotations.send' | 'bookings.manage' | 'verification.submit') {
  return useMembership()?.permissions.includes(permission) ?? false;
}

/** Everything cached for one business sits under this key. */
export const businessKey = (businessId: string, ...rest: unknown[]) => ['business', businessId, ...rest];

/** Leads, quotations, bookings, counts and messages change together, so refresh them together. */
export function useInvalidateBusiness() {
  const queryClient = useQueryClient();
  const businessId = useBusinessId();
  return () => queryClient.invalidateQueries({ queryKey: businessKey(businessId) });
}

export const useCategories = () => useQuery({ queryKey: ['categories'], queryFn: () => api.get<{ items: Category[] }>('/categories').then((r) => r.items), staleTime: 10 * 60_000 });

export function useBusiness() {
  const id = useBusinessId();
  return useQuery({ queryKey: businessKey(id, 'profile'), queryFn: () => api.get<BusinessView>(`/businesses/${id}`), enabled: Boolean(id) });
}

export function useVerification() {
  const id = useBusinessId();
  return useQuery({ queryKey: businessKey(id, 'verification'), queryFn: () => api.get<VerificationView>(`/businesses/${id}/verification`), enabled: Boolean(id) });
}

export function useCreateBusiness() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateBusinessInput) => api.post<BusinessView>('/businesses', input),
    onSuccess: (business) => {
      useSelectedBusiness.getState().select(business.id);
      // `/me` now has a membership, which opens the main app.
      return queryClient.invalidateQueries({ queryKey: meKey });
    },
  });
}

export function useUpdateBusiness() {
  const queryClient = useQueryClient();
  const id = useBusinessId();
  return useMutation({
    mutationFn: (input: UpdateBusinessInput) => api.patch<BusinessView>(`/businesses/${id}`, input),
    onSuccess: (business) => {
      queryClient.setQueryData(businessKey(id, 'profile'), business);
      return Promise.all([queryClient.invalidateQueries({ queryKey: meKey }), queryClient.invalidateQueries({ queryKey: businessKey(id, 'dashboard') })]);
    },
  });
}

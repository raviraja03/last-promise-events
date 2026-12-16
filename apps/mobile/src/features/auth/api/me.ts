import { useQuery } from '@tanstack/react-query';

import type { Me } from '@lp/contracts';

import { useSessionStore } from '@/features/auth/state/useSessionStore';
import { api } from '@/shared/api/apiClient';

export const meKey = ['me'] as const;

/** The signed-in user, from the server. `data` is undefined for guests. */
export function useMe() {
  const signedIn = useSessionStore((state) => state.status === 'authenticated');
  return useQuery({ queryKey: meKey, queryFn: () => api.get<Me>('/me'), enabled: signedIn, staleTime: 60_000 });
}

export function useIsSignedIn() {
  return useSessionStore((state) => state.status === 'authenticated');
}

import { Platform } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';

import type { SessionResponse } from '@lp/contracts';

import { meKey } from '@/features/auth/api/me';
import { useSessionStore } from '@/features/auth/state/useSessionStore';
import { api } from '@/shared/api/apiClient';

/** Sign in / sign out, keeping the query cache in step with the session. */
export function useSessionActions() {
  const queryClient = useQueryClient();
  return {
    async signIn(email: string, password: string) {
      const result = await api.post<SessionResponse>('/auth/sessions', { email, password, app: 'CONSUMER', platform: Platform.OS === 'ios' ? 'ios' : 'android' });
      queryClient.clear();
      await useSessionStore.getState().setSession(result.token);
      queryClient.setQueryData(meKey, result.me);
      return result.me;
    },
    async signOut() {
      await api.delete('/auth/sessions/current').catch(() => undefined);
      await useSessionStore.getState().clearSession();
      queryClient.clear();
    },
  };
}

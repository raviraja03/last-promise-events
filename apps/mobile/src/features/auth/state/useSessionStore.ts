import { create } from 'zustand';

import { sessionStorage } from '@/features/auth/session/sessionStorage';

type SessionStatus = 'restoring' | 'authenticated' | 'unauthenticated' | 'unavailable';

type SessionState = {
  status: SessionStatus;
  session: string | null;
  restoreSession: () => Promise<void>;
  setSession: (session: string) => Promise<void>;
  clearSession: () => Promise<void>;
};

export const useSessionStore = create<SessionState>((set) => ({
  status: 'restoring',
  session: null,
  restoreSession: async () => {
    set({ status: 'restoring' });
    try {
      const session = await sessionStorage.get();
      set({ session, status: session ? 'authenticated' : 'unauthenticated' });
    } catch {
      set({ session: null, status: 'unavailable' });
    }
  },
  setSession: async (session) => {
    await sessionStorage.set(session);
    set({ session, status: 'authenticated' });
  },
  clearSession: async () => {
    await sessionStorage.clear();
    set({ session: null, status: 'unauthenticated' });
  },
}));

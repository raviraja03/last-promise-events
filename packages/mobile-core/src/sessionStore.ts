import { create } from 'zustand';

import type { SessionStorage } from './sessionStorage';

export type SessionStatus = 'restoring' | 'authenticated' | 'unauthenticated' | 'unavailable';

export type SessionState = {
  status: SessionStatus;
  session: string | null;
  restoreSession: () => Promise<void>;
  setSession: (session: string) => Promise<void>;
  clearSession: () => Promise<void>;
};

/**
 * Client-side session state. It only reflects whether a token is stored: who the user is and what
 * they may do always comes from the server (`GET /api/v1/me`).
 */
export function createSessionStore(storage: SessionStorage) {
  return create<SessionState>((set) => ({
    status: 'restoring',
    session: null,
    restoreSession: async () => {
      set({ status: 'restoring' });
      try {
        const session = await storage.get();
        set({ session, status: session ? 'authenticated' : 'unauthenticated' });
      } catch {
        set({ session: null, status: 'unavailable' });
      }
    },
    setSession: async (session) => {
      await storage.set(session);
      set({ session, status: 'authenticated' });
    },
    clearSession: async () => {
      await storage.clear();
      set({ session: null, status: 'unauthenticated' });
    },
  }));
}

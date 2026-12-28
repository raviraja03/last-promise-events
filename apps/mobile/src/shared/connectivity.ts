import { create } from 'zustand';

/**
 * Whether the API was reachable on the last request. Set by the API client (no extra native
 * module): a network failure marks the app offline, the next successful response marks it online.
 */
export const useConnectivity = create<{ offline: boolean; setOffline: (offline: boolean) => void }>((set) => ({
  offline: false,
  setOffline: (offline) => set((s) => (s.offline === offline ? s : { offline })),
}));

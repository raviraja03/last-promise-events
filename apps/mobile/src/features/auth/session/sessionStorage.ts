import * as SecureStore from 'expo-secure-store';

const SESSION_KEY = 'last-promise.session.v1';

export interface SessionStorage {
  get(): Promise<string | null>;
  set(session: string): Promise<void>;
  clear(): Promise<void>;
}

export const sessionStorage: SessionStorage = {
  get: () => SecureStore.getItemAsync(SESSION_KEY),
  set: async (session) => { await SecureStore.setItemAsync(SESSION_KEY, session); },
  clear: async () => { await SecureStore.deleteItemAsync(SESSION_KEY); },
};

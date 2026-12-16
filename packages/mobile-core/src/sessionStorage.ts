import * as SecureStore from 'expo-secure-store';

/** Persists the opaque session token. Nothing else sensitive is stored on the device. */
export interface SessionStorage {
  get(): Promise<string | null>;
  set(session: string): Promise<void>;
  clear(): Promise<void>;
}

/** SecureStore-backed storage. Use a distinct key per app (each app also has its own keychain). */
export function createSecureSessionStorage(key: string): SessionStorage {
  return {
    get: () => SecureStore.getItemAsync(key),
    set: async (session) => { await SecureStore.setItemAsync(key, session); },
    clear: async () => { await SecureStore.deleteItemAsync(key); },
  };
}

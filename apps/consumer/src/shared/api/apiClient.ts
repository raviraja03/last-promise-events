import { ApiError, createApiClient, NetworkError } from '@lp/api-client';

import { useSessionStore } from '@/features/auth/state/useSessionStore';
import { environment, requireApiBaseUrl } from '@/shared/config/environment';
import { useConnectivity } from '@/shared/connectivity';

const client = createApiClient({
  getBaseUrl: requireApiBaseUrl,
  getAuthToken: () => useSessionStore.getState().session,
});

type Query = Record<string, string | number | boolean | undefined | null>;

function withQuery(path: string, query?: Query) {
  const params = Object.entries(query ?? {}).filter(([, v]) => v !== undefined && v !== null && v !== '');
  return params.length ? `${path}?${params.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`).join('&')}` : path;
}

async function send<T>(method: string, path: string, body?: unknown, headers?: Record<string, string>): Promise<T> {
  const hadToken = Boolean(useSessionStore.getState().session);
  try {
    const result = await client.request<T>(`/api/v1${path}`, {
      method,
      headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    useConnectivity.getState().setOffline(false);
    return result;
  } catch (error) {
    useConnectivity.getState().setOffline(error instanceof NetworkError);
    // The stored session expired or was revoked elsewhere: drop it so the app shows signed-out state.
    if (hadToken && error instanceof ApiError && error.status === 401) await useSessionStore.getState().clearSession();
    throw error;
  }
}

/** The Consumer app's `/api/v1` client. */
export const api = {
  get: <T>(path: string, query?: Query) => send<T>('GET', withQuery(path, query)),
  post: <T>(path: string, body?: unknown, headers?: Record<string, string>) => send<T>('POST', path, body ?? {}, headers),
  put: <T>(path: string) => send<T>('PUT', path),
  patch: <T>(path: string, body: unknown) => send<T>('PATCH', path, body),
  delete: <T>(path: string, body?: unknown) => send<T>('DELETE', path, body),
};

/** Media paths from the API are relative (`/api/v1/media/…`). */
export function mediaUrl(path: string | null | undefined) {
  return path && environment.hasApiBaseUrl ? `${environment.apiBaseUrl}${path}` : null;
}

/** RFC 4122 v4 id for Idempotency-Key headers. */
export function newIdempotencyKey() {
  const bytes = new Uint8Array(16);
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes);
  else for (let i = 0; i < 16; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function errorMessage(error: unknown) {
  if (error instanceof Error) return error.message;
  return 'Something went wrong. Please try again.';
}

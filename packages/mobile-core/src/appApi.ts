import { ApiError, createApiClient, NetworkError } from '@lp/api-client';

import { useConnectivity } from './connectivity';
import type { createSessionStore } from './sessionStore';

type Query = Record<string, string | number | boolean | undefined | null>;

function withQuery(path: string, query?: Query) {
  const params = Object.entries(query ?? {}).filter(([, v]) => v !== undefined && v !== null && v !== '');
  return params.length ? `${path}?${params.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`).join('&')}` : path;
}

/** An app's `/api/v1` client, bound to its session store and the shared connectivity flag. */
export function createAppApi({ getBaseUrl, sessionStore }: { getBaseUrl: () => string; sessionStore: ReturnType<typeof createSessionStore> }) {
  const client = createApiClient({ getBaseUrl, getAuthToken: () => sessionStore.getState().session });

  async function send<T>(method: string, path: string, body?: unknown, headers?: Record<string, string>): Promise<T> {
    const hadToken = Boolean(sessionStore.getState().session);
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
      if (hadToken && error instanceof ApiError && error.status === 401) await sessionStore.getState().clearSession();
      throw error;
    }
  }

  return {
    get: <T>(path: string, query?: Query) => send<T>('GET', withQuery(path, query)),
    post: <T>(path: string, body?: unknown, headers?: Record<string, string>) => send<T>('POST', path, body ?? {}, headers),
    put: <T>(path: string) => send<T>('PUT', path),
    patch: <T>(path: string, body: unknown) => send<T>('PATCH', path, body),
    delete: <T>(path: string, body?: unknown) => send<T>('DELETE', path, body),
  };
}

export function errorMessage(error: unknown) {
  if (error instanceof Error) return error.message;
  return 'Something went wrong. Please try again.';
}

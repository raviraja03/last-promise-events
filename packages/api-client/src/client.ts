import { parseApiErrorBody } from '@lp/contracts';
import { joinUrl } from '@lp/utils';

import { ApiError, NetworkError } from './errors';

export type ApiClientOptions = {
  /** Returns the API origin. Called per request so configuration errors surface at call time. */
  getBaseUrl: () => string;
  /** Returns the current session token, if any; sent as `Authorization: Bearer <token>`. */
  getAuthToken?: () => string | null | undefined;
};

export type ApiClient = {
  request<T>(path: string, init?: RequestInit): Promise<T>;
};

export function createApiClient({ getBaseUrl, getAuthToken }: ApiClientOptions): ApiClient {
  return {
    async request<T>(path: string, init?: RequestInit): Promise<T> {
      const url = joinUrl(getBaseUrl(), path);
      const token = getAuthToken?.();
      let response: Response;
      try {
        response = await fetch(url, {
          ...init,
          headers: {
            Accept: 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            ...init?.headers,
          },
        });
      } catch {
        throw new NetworkError();
      }

      const body: unknown = response.status === 204 ? undefined : await response.json().catch(() => undefined);
      if (!response.ok) {
        const parsed = parseApiErrorBody(body);
        throw new ApiError(
          parsed.message ?? `Request failed (${response.status}).`,
          response.status,
          parsed.code,
          parsed.fields,
          parsed.requestId ?? response.headers.get('x-request-id') ?? undefined,
        );
      }

      return body as T;
    },
  };
}

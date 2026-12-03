import { ApiError, NetworkError } from '@/shared/api/apiError';
import { requireApiBaseUrl } from '@/shared/config/environment';

type ErrorPayload = { message?: unknown; error?: unknown; code?: unknown };

export async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const baseUrl = requireApiBaseUrl();
  let response: Response;
  try {
    response = await fetch(`${baseUrl}/${path.replace(/^\/+/, '')}`, {
      ...init,
      headers: { Accept: 'application/json', ...init?.headers },
    });
  } catch {
    throw new NetworkError();
  }

  const body: unknown = await response.json().catch(() => undefined);
  if (!response.ok) {
    const payload = body && typeof body === 'object' ? body as ErrorPayload : {};
    const message = typeof payload.message === 'string'
      ? payload.message
      : typeof payload.error === 'string' ? payload.error : `Request failed (${response.status}).`;
    throw new ApiError(message, response.status, typeof payload.code === 'string' ? payload.code : undefined);
  }

  return body as T;
}

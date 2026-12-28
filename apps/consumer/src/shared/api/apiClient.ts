import { createAppApi } from '@lp/mobile-core';

import { environment, requireApiBaseUrl } from '@/shared/config/environment';
import { useSessionStore } from '@/shared/session/useSessionStore';

export { errorMessage } from '@lp/mobile-core';

/** The Consumer app's `/api/v1` client. */
export const api = createAppApi({ getBaseUrl: requireApiBaseUrl, sessionStore: useSessionStore });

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

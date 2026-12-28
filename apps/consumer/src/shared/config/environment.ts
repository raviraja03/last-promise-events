import { isSecureOrLocalUrl, trimTrailingSlashes } from '@lp/utils';

/**
 * Local development: on the Android emulator, `localhost` reaches the host machine once the port is
 * forwarded with `adb reverse tcp:3300 tcp:3300` (see apps/consumer/README.md).
 */
const apiBaseUrl = process.env.EXPO_PUBLIC_API_BASE_URL?.trim() ?? '';

export const environment = {
  apiBaseUrl: trimTrailingSlashes(apiBaseUrl),
  hasApiBaseUrl: apiBaseUrl.length > 0 && isSecureOrLocalUrl(apiBaseUrl),
} as const;

export function requireApiBaseUrl() {
  if (!environment.hasApiBaseUrl) {
    throw new Error('EXPO_PUBLIC_API_BASE_URL must be set to an HTTPS API origin before making requests.');
  }
  return environment.apiBaseUrl;
}

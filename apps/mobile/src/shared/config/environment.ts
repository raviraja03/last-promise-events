const apiBaseUrl = process.env.EXPO_PUBLIC_API_BASE_URL?.trim() ?? '';

function isValidApiUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  } catch {
    return false;
  }
}

export const environment = {
  apiBaseUrl: apiBaseUrl.replace(/\/+$/, ''),
  hasApiBaseUrl: apiBaseUrl.length > 0 && isValidApiUrl(apiBaseUrl),
} as const;

export function requireApiBaseUrl() {
  if (!environment.hasApiBaseUrl) {
    throw new Error('EXPO_PUBLIC_API_BASE_URL must be set to an HTTPS API origin before making requests.');
  }
  return environment.apiBaseUrl;
}

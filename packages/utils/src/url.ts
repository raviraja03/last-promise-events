/** True for https URLs, and for http on localhost / 127.0.0.1 (local development only). */
export function isSecureOrLocalUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  } catch {
    return false;
  }
}

export function trimTrailingSlashes(value: string): string {
  return value.replace(/\/+$/, '');
}

/** Joins an origin (with or without trailing slash) and a path (with or without leading slash). */
export function joinUrl(baseUrl: string, path: string): string {
  return `${trimTrailingSlashes(baseUrl)}/${path.replace(/^\/+/, '')}`;
}

import type { AuthMode } from "../env";

/**
 * Session cookie names, one per auth mode, so a development cookie is never read in `api` mode.
 *
 * - `api`: `__Host-` prefix (ADR-002): host-only, Secure, Path=/, HttpOnly, SameSite=Strict. Holds the
 *   opaque 15-minute access token issued by apps/api (ADR-006). Browsers accept Secure cookies on
 *   http://localhost, so local development works without TLS.
 * - `development-placeholder`: plain name, because `__Host-` requires Secure and local development runs on
 *   http. Only ever set when the placeholder is enabled, which the environment refuses in production.
 */
export const SESSION_COOKIE: Record<AuthMode, string> = {
  api: "__Host-lp_admin_session",
  "development-placeholder": "lp_admin_dev_session",
};

/** The rotating refresh token (`api` mode). Lives until the session's absolute expiry (12 h). */
export const REFRESH_COOKIE = "__Host-lp_admin_refresh";
/** The short-lived MFA challenge between the password step and the code step (`api` mode). */
export const MFA_CHALLENGE_COOKIE = "__Host-lp_admin_mfa";

/** The access cookie expires this long before the token, so the proxy refreshes before the API refuses it. */
export const ACCESS_COOKIE_SKEW_SECONDS = 30;

/** Development placeholder session lifetime: a working day. Real limits come from ADR-006 (30 min idle, 12 h). */
export const DEV_SESSION_TTL_SECONDS = 8 * 60 * 60;

export type CookieOptions = {
  httpOnly: true;
  secure: true;
  sameSite: "strict";
  path: "/";
  maxAge: number;
};

export function apiCookieOptions(maxAgeSeconds: number): CookieOptions {
  return {
    httpOnly: true,
    secure: true,
    sameSite: "strict",
    path: "/",
    maxAge: Math.max(0, Math.floor(maxAgeSeconds)),
  };
}

/** The token pair apps/api returns from sign-in and refresh. Never sent to the browser as data. */
export type SessionTokens = {
  accessToken: string;
  accessExpiresAt: string;
  refreshToken: string;
  absoluteExpiresAt: string;
};

export type CookieWrite = { name: string; value: string; options: CookieOptions };

/** The cookies that hold a session, with lifetimes derived from the API's expiry times. */
export function sessionCookieWrites(tokens: SessionTokens, nowMs = Date.now()): CookieWrite[] {
  const seconds = (iso: string) => (Date.parse(iso) - nowMs) / 1000;
  return [
    {
      name: SESSION_COOKIE.api,
      value: tokens.accessToken,
      options: apiCookieOptions(seconds(tokens.accessExpiresAt) - ACCESS_COOKIE_SKEW_SECONDS),
    },
    {
      name: REFRESH_COOKIE,
      value: tokens.refreshToken,
      options: apiCookieOptions(seconds(tokens.absoluteExpiresAt)),
    },
  ];
}

/** Every cookie a sign-out or failed refresh must clear. */
export const ALL_SESSION_COOKIES = [...Object.values(SESSION_COOKIE), REFRESH_COOKIE, MFA_CHALLENGE_COOKIE];

export type ClearedCookieWrite = {
  name: string;
  value: "";
  options: { httpOnly: true; secure: boolean; sameSite: "strict"; path: "/"; maxAge: 0 };
};

/**
 * Expiring writes for the named cookies. Use these instead of `cookies().delete(name)`: a bare delete sends
 * no `Secure` attribute, and browsers ignore a `__Host-` Set-Cookie without `Secure`, so the cookie would
 * stay in the browser.
 */
export function clearedCookieWrites(names: readonly string[] = ALL_SESSION_COOKIES): ClearedCookieWrite[] {
  return names.map((name) => ({
    name,
    value: "",
    options: { httpOnly: true, secure: name.startsWith("__Host-"), sameSite: "strict", path: "/", maxAge: 0 },
  }));
}

/** The MFA challenge cookie value: which step it is for, and the challenge token. */
export type MfaChallenge = { step: "verify" | "enrol"; token: string };

export function encodeMfaChallenge(challenge: MfaChallenge): string {
  return `${challenge.step}.${challenge.token}`;
}

export function decodeMfaChallenge(value: string | undefined): MfaChallenge | null {
  if (!value) return null;
  const match = /^(verify|enrol)\.(lpsc_[A-Za-z0-9_-]{43})$/.exec(value);
  return match ? { step: match[1] as MfaChallenge["step"], token: match[2]! } : null;
}

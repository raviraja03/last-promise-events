import type { AuthProvider, StaffSession } from "../types";

/**
 * Real staff authentication, delegated to apps/api (ADR-006, ADR-007).
 *
 * Planned contract (built when the API's `auth`/`rbac` modules exist, API track Phase 2):
 * 1. Sign-in: the login Server Action posts credentials (and the TOTP code, ADR-006) to the API, which
 *    returns an opaque session token. admin-web stores it in the `__Host-` cookie (HttpOnly, Secure,
 *    SameSite=Strict); the browser never sees it in JavaScript.
 * 2. Every request: `getSession` sends the token to the API's current-session endpoint server-to-server and
 *    receives the user and their effective permission keys. Nothing is decided locally.
 * 3. Sign-out and revocation are API calls; access changes revoke sessions server-side (ADR-007).
 *
 * Until then this provider reports that no session exists, so every protected route redirects to sign-in,
 * and sign-in reports "unavailable". It fails closed.
 */
export function createApiAuthProvider(): AuthProvider {
  return {
    mode: "api",
    async getSession(): Promise<StaffSession | null> {
      return null;
    },
  };
}

export const API_SIGN_IN_UNAVAILABLE_MESSAGE =
  "Staff sign-in is not available yet. It is enabled when the staff authentication API is released.";

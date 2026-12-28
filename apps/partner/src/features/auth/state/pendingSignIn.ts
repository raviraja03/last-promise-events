/**
 * Holds the just-registered credentials in memory only (never persisted) so the app can sign the
 * user in straight after they enter their email verification code. Cleared after use.
 */
let pending: { email: string; password: string } | null = null;

export const pendingSignIn = {
  set(email: string, password: string) { pending = { email, password }; },
  take(email: string) {
    const value = pending && pending.email === email ? pending : null;
    pending = null;
    return value;
  },
};

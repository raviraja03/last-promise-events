import type { AuthMode } from "../env";

/**
 * Session cookie names, one per auth mode, so a development cookie is never read in `api` mode.
 *
 * - `api`: `__Host-` prefix (ADR-002): host-only, Secure, Path=/; HttpOnly and SameSite=Strict are set when
 *   the API session is stored. It will hold the opaque session token issued by apps/api (ADR-006).
 * - `development-placeholder`: plain name, because `__Host-` requires Secure and local development runs on
 *   http. Only ever set when the placeholder is enabled, which the environment refuses in production.
 */
export const SESSION_COOKIE: Record<AuthMode, string> = {
  api: "__Host-lp_admin_session",
  "development-placeholder": "lp_admin_dev_session",
};

/** Development placeholder session lifetime: a working day. Real limits come from ADR-006 (30 min idle, 12 h). */
export const DEV_SESSION_TTL_SECONDS = 8 * 60 * 60;

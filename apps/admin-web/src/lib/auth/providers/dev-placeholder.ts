import { navigationPermissions } from "../../../config/navigation";
import { verifyDevSession } from "../session-token";
import type { AuthProvider, StaffSession } from "../types";

/**
 * DEVELOPMENT PLACEHOLDER: NOT AUTHENTICATION.
 *
 * Lets engineers build and review admin screens before the staff-authentication API exists. No credentials
 * are checked. The environment schema refuses this mode when NODE_ENV=production, so `next build` /
 * `next start` (and therefore any deployment) cannot enable it. Every screen shows a banner while it is on.
 *
 * The placeholder user sees every navigation item, so all screens can be reviewed. That is not an RBAC
 * decision: real grants come from apps/api.
 */
export const DEV_PLACEHOLDER_USER = {
  id: "dev-placeholder",
  name: "Development User",
  email: "dev-placeholder@localhost",
  roleLabel: "Development placeholder",
} as const;

export function createDevPlaceholderProvider(secret: string): AuthProvider {
  return {
    mode: "development-placeholder",
    async getSession(cookieValue): Promise<StaffSession | null> {
      const payload = await verifyDevSession(cookieValue, secret);
      if (!payload || payload.sub !== DEV_PLACEHOLDER_USER.id) return null;
      return {
        mode: "development-placeholder",
        user: { ...DEV_PLACEHOLDER_USER },
        permissions: navigationPermissions(),
        // Not a Super Admin: the placeholder only reveals screens; apps/api grants nothing to it.
        isSuperAdmin: false,
        roleKeys: [],
      };
    },
  };
}

import "server-only";

import { headers } from "next/headers";

import { getServerEnv } from "../../server-env";
import { callStaffApi, clientIpFrom, roleLabelOf } from "../staff-api";
import type { AuthProvider, StaffSession } from "../types";

type ApiSessionBody = {
  staff: { id: string; email: string; fullName: string };
  isSuperAdmin: boolean;
  roleKeys: string[];
  permissions: string[];
};

/**
 * Real staff authentication, delegated to apps/api (ADR-006, ADR-007; Phase 4).
 *
 * The access token from the `__Host-` cookie is sent server-to-server to `GET /admin/auth/session`, which
 * returns the staff member and their effective permissions. Nothing is decided locally: an expired,
 * revoked or unknown token is simply "no session" (fail closed).
 */
export function createApiAuthProvider(): AuthProvider {
  return {
    mode: "api",
    async getSession(accessToken): Promise<StaffSession | null> {
      if (!accessToken) return null;
      const requestHeaders = await headers();
      const result = await callStaffApi<ApiSessionBody>(
        getServerEnv().ADMIN_API_BASE_URL,
        "/admin/auth/session",
        {
          token: accessToken,
          clientIp: clientIpFrom(requestHeaders),
          userAgent: requestHeaders.get("user-agent") ?? undefined,
        },
      );
      if (!result.ok) return null;
      const body = result.data;
      return {
        mode: "api",
        user: {
          id: body.staff.id,
          name: body.staff.fullName,
          email: body.staff.email,
          roleLabel: roleLabelOf(body.roleKeys, body.isSuperAdmin),
        },
        permissions: body.permissions,
        isSuperAdmin: body.isSuperAdmin,
        roleKeys: body.roleKeys,
      };
    },
  };
}

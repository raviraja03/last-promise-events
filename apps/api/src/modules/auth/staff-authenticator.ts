import { Injectable } from "@nestjs/common";
import type { Request } from "express";

import type { Principal } from "../../common/auth/index.js";
import { AuthzService, requiresMfa } from "../rbac/index.js";
import { StaffSessionsService } from "./staff-sessions.service.js";

/** Injection token for the active Authenticator. */
export const AUTHENTICATOR = Symbol("AUTHENTICATOR");

/**
 * Resolves the caller from a request (ADR-006: `Authorization: Bearer <opaque token>`, sent by the
 * admin-web BFF server-to-server). Returns null when there is no valid session; never throws for a bad
 * token.
 */
export interface Authenticator {
  authenticate(req: Request): Promise<Principal | null>;
}

function bearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (typeof header !== "string") return null;
  const match = /^Bearer ([A-Za-z0-9_-]{1,128})$/.exec(header.trim());
  return match ? match[1]! : null;
}

/**
 * Staff sessions (D22). The grant set is read from the database on every request (no cache), so a
 * revoked role or a suspension takes effect on the next request even before the session is revoked.
 */
@Injectable()
export class StaffAuthenticator implements Authenticator {
  private readonly sessions: StaffSessionsService;
  private readonly authz: AuthzService;

  constructor(sessions: StaffSessionsService, authz: AuthzService) {
    this.sessions = sessions;
    this.authz = authz;
  }

  async authenticate(req: Request): Promise<Principal | null> {
    const token = bearerToken(req);
    if (!token) return null;
    const session = await this.sessions.resolveAccess(token);
    if (!session || session.staff.status !== "ACTIVE") return null;

    const loaded = await this.authz.loadGrantSet(session.staffId, { active: true, mfaSatisfied: true });
    // A session exists only after a completed sign-in, which includes the second factor whenever the
    // account has one. If MFA became required since, without enrolment, nothing is allowed (deny).
    const set = { ...loaded, mfaSatisfied: session.staff.mfaEnabledAt !== null || !requiresMfa(loaded) };
    return {
      kind: "staff",
      id: session.staffId,
      sessionId: session.id,
      permissions: new Set(this.authz.effectivePermissions(set)),
      isSuperAdmin: set.isSuperAdmin,
      roleKeys: set.roleKeys,
      authz: set,
    };
  }
}

import { Injectable } from "@nestjs/common";

import type { Principal } from "../../common/auth/index.js";
import { ApiException } from "../../common/http/api-exception.js";
import { ErrorCode } from "../../common/http/error-codes.js";
import { PrismaService, type PrismaTx } from "../../infrastructure/prisma/index.js";
import {
  ASSIGNABLE_SCOPE_TYPES,
  type AssignableScopeType,
  type Decision,
  evaluate,
  type Grant,
  type GrantRequest,
  type GrantSet,
  type ResourceRef,
  type ScopeFilter,
  type ScopeType,
  withinCeiling,
} from "./evaluator.js";
import { PERMISSION_KEYS } from "./permission-registry.js";
import { MFA_EXEMPT_ROLE_KEYS } from "./role-templates.js";

export interface AccountState {
  readonly active: boolean;
  readonly mfaSatisfied: boolean;
}

function constraintIds(value: unknown): string[] | undefined {
  if (value && typeof value === "object" && Array.isArray((value as { ids?: unknown }).ids)) {
    return (value as { ids: unknown[] }).ids.filter((id): id is string => typeof id === "string");
  }
  return undefined;
}

/** ADR-006 §5: MFA is required unless every active role is MFA-exempt (Viewer) and no ALLOW override exists. */
export function requiresMfa(set: GrantSet): boolean {
  if (set.isSuperAdmin) return true;
  if (set.allows.some((grant) => grant.source.kind === "override")) return true;
  return set.roleKeys.some((key) => !MFA_EXEMPT_ROLE_KEYS.has(key));
}

/**
 * Loads a staff member's grants from the RBAC tables and answers authorisation questions with the pure
 * evaluator. No caching: every request reads current grants, so revocation is immediate (ADR-007 §5;
 * the `permissions_version` column is kept for a cache later).
 */
@Injectable()
export class AuthzService {
  private readonly prisma: PrismaService;

  constructor(prisma: PrismaService) {
    this.prisma = prisma;
  }

  async loadGrantSet(
    staffId: string,
    state: AccountState,
    tx?: PrismaTx,
    now = new Date(),
  ): Promise<GrantSet> {
    const db = tx ?? this.prisma.client;
    const [assignments, overrides, scopes] = await Promise.all([
      db.staffRoleAssignment.findMany({
        where: {
          staffId,
          revokedAt: null,
          effectiveFrom: { lte: now },
          OR: [{ effectiveTo: null }, { effectiveTo: { gt: now } }],
          role: { status: "ACTIVE" },
        },
        include: { role: { include: { grants: { include: { permission: true } } } } },
      }),
      db.staffPermissionOverride.findMany({
        where: { staffId, revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
        include: { permission: true },
      }),
      db.staffAccessScope.findMany({ where: { staffId, revokedAt: null } }),
    ]);

    const allows: Grant[] = [];
    const denies: Grant[] = [];
    for (const assignment of assignments) {
      for (const grant of assignment.role.grants) {
        if (grant.permission.deprecatedAt) continue;
        allows.push({
          permissionKey: grant.permission.key,
          scopeType: grant.scopeType as ScopeType,
          ...(constraintIds(grant.scopeConstraint) ? { ids: constraintIds(grant.scopeConstraint)! } : {}),
          source: { kind: "role", roleKey: assignment.role.key },
        });
      }
    }
    for (const override of overrides) {
      if (override.permission.deprecatedAt) continue;
      const grant: Grant = {
        permissionKey: override.permission.key,
        scopeType: override.scopeType as ScopeType,
        ...(constraintIds(override.scopeConstraint) ? { ids: constraintIds(override.scopeConstraint)! } : {}),
        source: { kind: "override", overrideId: override.id },
      };
      (override.effect === "DENY" ? denies : allows).push(grant);
    }
    const byType = Object.fromEntries(
      ASSIGNABLE_SCOPE_TYPES.map((type) => [
        type,
        scopes.filter((scope) => scope.scopeType === type).map((scope) => scope.scopeId),
      ]),
    ) as Record<AssignableScopeType, string[]>;

    return {
      staffId,
      active: state.active,
      mfaSatisfied: state.mfaSatisfied,
      isSuperAdmin: assignments.some((assignment) => assignment.role.isSuperAdmin),
      roleKeys: [...new Set(assignments.map((assignment) => assignment.role.key))],
      allows,
      denies,
      scopes: byType,
    };
  }

  /** ADR-006 §5: required unless every active role is MFA-exempt (Viewer) and there are no ALLOW overrides. */
  async mfaRequired(staffId: string, tx?: PrismaTx): Promise<boolean> {
    return requiresMfa(await this.loadGrantSet(staffId, { active: true, mfaSatisfied: true }, tx));
  }

  effectivePermissions(set: GrantSet): string[] {
    return PERMISSION_KEYS.filter((key) => evaluate(set, key).allowed);
  }

  grantSetOf(principal: Principal): GrantSet {
    const set = principal.authz as GrantSet | undefined;
    if (!set || set.staffId !== principal.id) throw new Error("Principal carries no RBAC grant set");
    return set;
  }

  decide(principal: Principal, permissionKey: string, resource?: ResourceRef): Decision {
    return evaluate(this.grantSetOf(principal), permissionKey, resource);
  }

  /**
   * After loading a resource and before returning or changing it (ADR-007 §3): out of scope is a 404
   * (the resource's existence is not revealed); in scope but explicitly denied is a 403.
   */
  assertScope(principal: Principal, permissionKey: string, resource: ResourceRef): void {
    const decision = this.decide(principal, permissionKey, resource);
    if (decision.allowed) return;
    if (decision.reason === "EXPLICIT_DENY") throw new ApiException(ErrorCode.FORBIDDEN);
    throw new ApiException(ErrorCode.NOT_FOUND);
  }

  /** For list endpoints: apply inside the database query, never by filtering fetched rows. */
  scopeFilter(principal: Principal, permissionKey: string): ScopeFilter {
    const decision = this.decide(principal, permissionKey);
    if (!decision.allowed || !decision.filter) throw new ApiException(ErrorCode.FORBIDDEN);
    return decision.filter;
  }

  /** Throws FORBIDDEN (details code DELEGATION_CEILING) unless every request is within the actor's ceiling. */
  assertWithinCeiling(principal: Principal, requests: readonly GrantRequest[]): void {
    const set = this.grantSetOf(principal);
    const outside = requests.filter((request) => !withinCeiling(set, request));
    if (outside.length > 0) {
      throw new ApiException(ErrorCode.FORBIDDEN, {
        message: "You can only grant or remove access that you hold yourself.",
        details: outside.map((request) => ({
          path: request.permissionKey,
          message: `outside your delegation ceiling at ${request.scopeType} scope`,
          code: "DELEGATION_CEILING",
        })),
      });
    }
  }

  assertSuperAdmin(principal: Principal, message: string): void {
    if (!this.grantSetOf(principal).isSuperAdmin) {
      throw new ApiException(ErrorCode.FORBIDDEN, {
        message,
        details: [{ path: "", message, code: "SUPER_ADMIN_ONLY" }],
      });
    }
  }
}

import { Injectable } from "@nestjs/common";

import { ApiException } from "../../common/http/api-exception.js";
import { ErrorCode } from "../../common/http/error-codes.js";
import { Prisma, PrismaService, type PrismaTx } from "../../infrastructure/prisma/index.js";
import type { AssignableScopeType, GrantRequest, ScopeType } from "./evaluator.js";
import { getPermission } from "./permission-registry.js";

const now = () => new Date();

/**
 * Primitives over the RBAC tables (role assignments, overrides, scopes). They take the caller's
 * transaction and do NOT decide who may call them: the users module orchestrates them with the
 * self-action, delegation-ceiling and last-Super-Admin rules in one transaction.
 */
@Injectable()
export class AccessService {
  private readonly prisma: PrismaService;

  constructor(prisma: PrismaService) {
    this.prisma = prisma;
  }

  async getRole(roleId: string, tx?: PrismaTx) {
    const role = await (tx ?? this.prisma.client).rbacRole.findUnique({
      where: { id: roleId },
      include: { grants: { include: { permission: true } } },
    });
    if (!role) throw new ApiException(ErrorCode.NOT_FOUND, { message: "Role not found." });
    return role;
  }

  /** The grants a role carries, as delegation requests (for the ceiling check on assign and revoke). */
  async roleGrantRequests(
    roleId: string,
    tx?: PrismaTx,
  ): Promise<{ isSuperAdmin: boolean; requests: GrantRequest[] }> {
    const role = await this.getRole(roleId, tx);
    return {
      isSuperAdmin: role.isSuperAdmin,
      requests: role.grants.map((grant) => ({
        permissionKey: grant.permission.key,
        scopeType: grant.scopeType as ScopeType,
        ...((grant.scopeConstraint as { ids?: string[] } | null)?.ids
          ? { ids: (grant.scopeConstraint as { ids: string[] }).ids }
          : {}),
      })),
    };
  }

  /** Staff IDs that currently hold an active Super Admin assignment. */
  async superAdminStaffIds(tx?: PrismaTx): Promise<string[]> {
    const at = now();
    const rows = await (tx ?? this.prisma.client).staffRoleAssignment.findMany({
      where: {
        revokedAt: null,
        effectiveFrom: { lte: at },
        OR: [{ effectiveTo: null }, { effectiveTo: { gt: at } }],
        role: { isSuperAdmin: true, status: "ACTIVE" },
      },
      select: { staffId: true },
    });
    return [...new Set(rows.map((row) => row.staffId))];
  }

  async listAccess(staffId: string, tx?: PrismaTx) {
    const db = tx ?? this.prisma.client;
    const at = now();
    const [assignments, overrides, scopes] = await Promise.all([
      db.staffRoleAssignment.findMany({
        where: { staffId, revokedAt: null, OR: [{ effectiveTo: null }, { effectiveTo: { gt: at } }] },
        include: { role: { select: { id: true, key: true, name: true, isSuperAdmin: true, status: true } } },
        orderBy: { createdAt: "asc" },
      }),
      db.staffPermissionOverride.findMany({
        where: { staffId, revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: at } }] },
        include: { permission: { select: { key: true, riskLevel: true } } },
        orderBy: { createdAt: "asc" },
      }),
      db.staffAccessScope.findMany({ where: { staffId, revokedAt: null }, orderBy: { createdAt: "asc" } }),
    ]);
    return { assignments, overrides, scopes };
  }

  async assignRole(
    tx: PrismaTx,
    input: { staffId: string; roleId: string; reason: string; effectiveTo?: Date; actorId: string | null },
  ) {
    const role = await this.getRole(input.roleId, tx);
    if (role.status !== "ACTIVE")
      throw new ApiException(ErrorCode.CONFLICT, { message: "The role is archived." });
    const existing = await tx.staffRoleAssignment.findFirst({
      where: {
        staffId: input.staffId,
        roleId: input.roleId,
        revokedAt: null,
        OR: [{ effectiveTo: null }, { effectiveTo: { gt: now() } }],
      },
    });
    if (existing)
      throw new ApiException(ErrorCode.ALREADY_EXISTS, {
        message: "The staff member already has this role.",
      });
    return tx.staffRoleAssignment.create({
      data: {
        staffId: input.staffId,
        roleId: input.roleId,
        reason: input.reason,
        assignedById: input.actorId,
        ...(input.effectiveTo ? { effectiveTo: input.effectiveTo } : {}),
      },
      include: { role: { select: { id: true, key: true, name: true, isSuperAdmin: true } } },
    });
  }

  async getActiveAssignment(tx: PrismaTx, staffId: string, assignmentId: string) {
    const assignment = await tx.staffRoleAssignment.findFirst({
      where: { id: assignmentId, staffId, revokedAt: null },
      include: { role: { select: { id: true, key: true, name: true, isSuperAdmin: true } } },
    });
    if (!assignment) throw new ApiException(ErrorCode.NOT_FOUND, { message: "Role assignment not found." });
    return assignment;
  }

  async revokeAssignment(
    tx: PrismaTx,
    assignmentId: string,
    input: { reason: string; actorId: string | null },
  ) {
    return tx.staffRoleAssignment.update({
      where: { id: assignmentId },
      data: { revokedAt: now(), revokedById: input.actorId, revokeReason: input.reason },
      include: { role: { select: { id: true, key: true, name: true, isSuperAdmin: true } } },
    });
  }

  async addOverride(
    tx: PrismaTx,
    input: {
      staffId: string;
      permissionKey: string;
      effect: "ALLOW" | "DENY";
      scopeType: ScopeType;
      ids?: readonly string[];
      reason: string;
      expiresAt?: Date;
      actorId: string | null;
    },
  ) {
    if (!getPermission(input.permissionKey)) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, {
        details: [{ path: "permissionKey", message: "Unknown permission" }],
        fields: { permissionKey: "Unknown permission" },
      });
    }
    const permission = await tx.rbacPermission.findUnique({ where: { key: input.permissionKey } });
    if (!permission || permission.deprecatedAt) {
      throw new ApiException(ErrorCode.CONFLICT, {
        message: "The permission is not available (run seed:rbac).",
      });
    }
    return tx.staffPermissionOverride.create({
      data: {
        staffId: input.staffId,
        permissionId: permission.id,
        effect: input.effect,
        scopeType: input.scopeType,
        scopeConstraint: input.ids ? { ids: [...input.ids] } : Prisma.JsonNull,
        reason: input.reason,
        createdById: input.actorId,
        ...(input.expiresAt ? { expiresAt: input.expiresAt } : {}),
      },
      include: { permission: { select: { key: true } } },
    });
  }

  async getActiveOverride(tx: PrismaTx, staffId: string, overrideId: string) {
    const override = await tx.staffPermissionOverride.findFirst({
      where: { id: overrideId, staffId, revokedAt: null },
      include: { permission: { select: { key: true } } },
    });
    if (!override) throw new ApiException(ErrorCode.NOT_FOUND, { message: "Override not found." });
    return override;
  }

  async revokeOverride(tx: PrismaTx, overrideId: string, actorId: string | null) {
    return tx.staffPermissionOverride.update({
      where: { id: overrideId },
      data: { revokedAt: now(), revokedById: actorId },
      include: { permission: { select: { key: true } } },
    });
  }

  async addScope(
    tx: PrismaTx,
    input: { staffId: string; scopeType: AssignableScopeType; scopeId: string; actorId: string | null },
  ) {
    const existing = await tx.staffAccessScope.findFirst({
      where: { staffId: input.staffId, scopeType: input.scopeType, scopeId: input.scopeId, revokedAt: null },
    });
    if (existing)
      throw new ApiException(ErrorCode.ALREADY_EXISTS, {
        message: "The staff member already has this scope.",
      });
    return tx.staffAccessScope.create({
      data: {
        staffId: input.staffId,
        scopeType: input.scopeType,
        scopeId: input.scopeId,
        createdById: input.actorId,
      },
    });
  }

  async getActiveScope(tx: PrismaTx, staffId: string, scopeRowId: string) {
    const scope = await tx.staffAccessScope.findFirst({
      where: { id: scopeRowId, staffId, revokedAt: null },
    });
    if (!scope) throw new ApiException(ErrorCode.NOT_FOUND, { message: "Scope not found." });
    return scope;
  }

  async revokeScope(tx: PrismaTx, scopeRowId: string, actorId: string | null) {
    return tx.staffAccessScope.update({
      where: { id: scopeRowId },
      data: { revokedAt: now(), revokedById: actorId },
    });
  }
}

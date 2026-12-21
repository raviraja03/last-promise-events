import { Injectable } from "@nestjs/common";

import type { Principal, RequestContext } from "../../common/auth/index.js";
import { ApiException } from "../../common/http/api-exception.js";
import { ErrorCode } from "../../common/http/error-codes.js";
import { DomainEventBus } from "../../common/events/index.js";
import { Prisma, PrismaService } from "../../infrastructure/prisma/index.js";
import { AuditService } from "../audit/index.js";
import { AuthzService } from "./authz.service.js";
import type { GrantRequest, ScopeType } from "./evaluator.js";
import { getPermission } from "./permission-registry.js";

export interface GrantInput {
  readonly permissionKey: string;
  readonly scopeType: ScopeType;
  readonly ids?: readonly string[];
}

const grantId = (grant: GrantInput) =>
  `${grant.permissionKey}@${grant.scopeType}:${[...(grant.ids ?? [])].sort().join(",")}`;

@Injectable()
export class RolesService {
  private readonly prisma: PrismaService;
  private readonly authz: AuthzService;
  private readonly audit: AuditService;
  private readonly events: DomainEventBus;

  constructor(prisma: PrismaService, authz: AuthzService, audit: AuditService, events: DomainEventBus) {
    this.prisma = prisma;
    this.authz = authz;
    this.audit = audit;
    this.events = events;
  }

  async list() {
    const roles = await this.prisma.client.rbacRole.findMany({
      orderBy: [{ isSystemTemplate: "desc" }, { name: "asc" }],
      include: {
        _count: { select: { grants: true } },
        assignments: { where: { revokedAt: null }, select: { staffId: true } },
      },
    });
    return roles.map(({ assignments, _count, ...role }) => ({
      ...role,
      grantCount: _count.grants,
      assignedStaffCount: new Set(assignments.map((assignment) => assignment.staffId)).size,
    }));
  }

  async get(roleId: string) {
    const role = await this.prisma.client.rbacRole.findUnique({
      where: { id: roleId },
      include: { grants: { include: { permission: true }, orderBy: { createdAt: "asc" } } },
    });
    if (!role) throw new ApiException(ErrorCode.NOT_FOUND, { message: "Role not found." });
    return {
      ...role,
      grants: role.grants.map((grant) => ({
        id: grant.id,
        permissionKey: grant.permission.key,
        riskLevel: grant.permission.riskLevel,
        scopeType: grant.scopeType,
        ids: (grant.scopeConstraint as { ids?: string[] } | null)?.ids ?? null,
      })),
    };
  }

  async create(
    principal: Principal,
    context: RequestContext,
    input: { key: string; name: string; description?: string; reason: string },
  ) {
    return this.prisma.client.$transaction(async (tx) => {
      if (await tx.rbacRole.findUnique({ where: { key: input.key } })) {
        throw new ApiException(ErrorCode.ALREADY_EXISTS, { message: "A role with this key already exists." });
      }
      const role = await tx.rbacRole.create({
        data: { key: input.key, name: input.name, description: input.description ?? null },
      });
      await this.audit.record(
        context,
        {
          action: "role.created",
          targetType: "role",
          targetId: role.id,
          permissionKey: "rbac.roles.manage",
          after: role,
          reason: input.reason,
        },
        tx,
      );
      return role;
    });
  }

  async update(
    principal: Principal,
    context: RequestContext,
    roleId: string,
    input: { name?: string; description?: string | null; status?: "ACTIVE" | "ARCHIVED"; reason: string },
  ) {
    let affected: string[] = [];
    const updated = await this.prisma.client.$transaction(async (tx) => {
      const role = await tx.rbacRole.findUnique({
        where: { id: roleId },
        include: { grants: { include: { permission: true } } },
      });
      if (!role) throw new ApiException(ErrorCode.NOT_FOUND, { message: "Role not found." });
      if (role.isSuperAdmin && input.status === "ARCHIVED") {
        throw new ApiException(ErrorCode.CONFLICT, {
          message: "The Super Admin role cannot be archived.",
          details: [
            { path: "status", message: "The Super Admin role cannot be archived.", code: "LAST_SUPER_ADMIN" },
          ],
        });
      }
      if (input.status && input.status !== role.status) {
        // Archiving takes the role's grants from everyone holding it; restoring gives them back.
        this.authz.assertWithinCeiling(
          principal,
          role.grants.map((grant) => this.requestOf(grant)),
        );
        affected = await this.assignedStaff(tx, roleId);
      }
      const next = await tx.rbacRole.update({
        where: { id: roleId },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
        },
      });
      const { grants: _grants, ...before } = role;
      await this.audit.record(
        context,
        {
          action: "role.updated",
          targetType: "role",
          targetId: roleId,
          permissionKey: "rbac.roles.manage",
          before,
          after: next,
          reason: input.reason,
        },
        tx,
      );
      return next;
    });
    if (affected.length > 0) {
      await this.events.publish("staff.access-changed", {
        staffIds: affected,
        reduced: input.status === "ARCHIVED",
        reason: "ROLE_STATUS_CHANGED",
      });
    }
    return updated;
  }

  /** Replaces a role's grant set (ADR-007 §1: explicit rows only, no wildcards). */
  async replaceGrants(
    principal: Principal,
    context: RequestContext,
    roleId: string,
    grants: readonly GrantInput[],
    reason: string,
  ) {
    for (const grant of grants) {
      const definition = getPermission(grant.permissionKey);
      if (!definition) {
        throw new ApiException(ErrorCode.VALIDATION_FAILED, {
          details: [{ path: "grants", message: `Unknown permission ${grant.permissionKey}` }],
          fields: { grants: `Unknown permission ${grant.permissionKey}` },
        });
      }
    }
    let affected: string[] = [];
    let reduced = false;
    const result = await this.prisma.client.$transaction(async (tx) => {
      const role = await tx.rbacRole.findUnique({
        where: { id: roleId },
        include: { grants: { include: { permission: true } } },
      });
      if (!role) throw new ApiException(ErrorCode.NOT_FOUND, { message: "Role not found." });
      if (role.isSuperAdmin) {
        throw new ApiException(ErrorCode.CONFLICT, {
          message: "Super Admin access comes from its flag; its grants cannot be edited.",
        });
      }
      const current = role.grants.map((grant) => ({ ...this.requestOf(grant), rowId: grant.id }));
      const wanted = new Map(grants.map((grant) => [grantId(grant), grant]));
      const existing = new Map(current.map((grant) => [grantId(grant), grant]));
      const added = [...wanted.entries()].filter(([id]) => !existing.has(id)).map(([, grant]) => grant);
      const removed = [...existing.entries()].filter(([id]) => !wanted.has(id)).map(([, grant]) => grant);
      // Ceiling applies both ways: you cannot hand out, or take away, what you do not hold.
      this.authz.assertWithinCeiling(principal, [...added, ...removed]);

      const permissions = await tx.rbacPermission.findMany({
        where: { key: { in: added.map((grant) => grant.permissionKey) } },
      });
      const permissionIds = new Map(permissions.map((permission) => [permission.key, permission]));
      for (const grant of added) {
        const permission = permissionIds.get(grant.permissionKey);
        if (!permission || permission.deprecatedAt) {
          throw new ApiException(ErrorCode.CONFLICT, {
            message: `Permission ${grant.permissionKey} is not available (run seed:rbac).`,
          });
        }
      }
      if (removed.length > 0)
        await tx.rbacRolePermission.deleteMany({
          where: { id: { in: removed.map((grant) => grant.rowId) } },
        });
      for (const grant of added) {
        await tx.rbacRolePermission.create({
          data: {
            roleId,
            permissionId: permissionIds.get(grant.permissionKey)!.id,
            scopeType: grant.scopeType,
            scopeConstraint: grant.ids ? { ids: [...grant.ids] } : Prisma.JsonNull,
            createdById: principal.id,
          },
        });
      }
      await this.audit.record(
        context,
        {
          action: "role.grants_replaced",
          targetType: "role",
          targetId: roleId,
          permissionKey: "rbac.roles.manage",
          before: current.map(({ rowId: _rowId, ...grant }) => grant),
          after: [...wanted.values()],
          reason,
        },
        tx,
      );
      if (added.length > 0 || removed.length > 0) affected = await this.assignedStaff(tx, roleId);
      reduced = removed.length > 0;
      return { added: added.length, removed: removed.length };
    });
    if (affected.length > 0) {
      await this.events.publish("staff.access-changed", {
        staffIds: affected,
        reduced,
        reason: "ROLE_GRANTS_CHANGED",
      });
    }
    return result;
  }

  private requestOf(grant: {
    scopeType: string;
    scopeConstraint: unknown;
    permission: { key: string };
  }): GrantRequest {
    const ids = (grant.scopeConstraint as { ids?: string[] } | null)?.ids;
    return {
      permissionKey: grant.permission.key,
      scopeType: grant.scopeType as ScopeType,
      ...(ids ? { ids } : {}),
    };
  }

  private async assignedStaff(tx: Prisma.TransactionClient, roleId: string): Promise<string[]> {
    const rows = await tx.staffRoleAssignment.findMany({
      where: { roleId, revokedAt: null },
      select: { staffId: true },
    });
    return [...new Set(rows.map((row) => row.staffId))];
  }
}

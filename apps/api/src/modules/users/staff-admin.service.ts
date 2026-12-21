import { Injectable, type OnModuleInit } from "@nestjs/common";

import type { Principal, RequestContext } from "../../common/auth/index.js";
import { DomainEventBus } from "../../common/events/index.js";
import { ApiException } from "../../common/http/api-exception.js";
import { ErrorCode } from "../../common/http/error-codes.js";
import { type PageQuery, pageWindow } from "../../common/pagination/index.js";
import { type Prisma, PrismaService, type PrismaTx } from "../../infrastructure/prisma/index.js";
import { AuditService } from "../audit/index.js";
import {
  AccessService,
  type AssignableScopeType,
  AuthzService,
  evaluate,
  getPermission,
  PERMISSIONS,
  type ResourceRef,
  type ScopeType,
} from "../rbac/index.js";
import { publicStaff, StaffAccountsService, type StaffStatus } from "./staff-accounts.service.js";

const resourceOf = (staff: { id: string; departmentId: string | null }): ResourceRef => ({
  departmentId: staff.departmentId,
  ownerId: staff.id,
});

/**
 * Staff administration (ADM-03..11): lists, detail, status changes, role assignment, overrides, scopes
 * and the permission preview. Every write enforces, in one transaction:
 *   - the route permission (guard) and the target's scope (404 outside it);
 *   - no self-administration (no self-escalation, ADR-007 §4);
 *   - only a Super Admin may act on a Super Admin, or grant Super Admin;
 *   - the delegation ceiling for anything granted or taken away;
 *   - last-active-Super-Admin protection, under row locks;
 * then writes the audit record and, after commit, publishes `staff.access-changed` (the auth module
 * revokes the target's sessions, ADR-006 §7).
 */
@Injectable()
export class StaffAdminService implements OnModuleInit {
  private readonly prisma: PrismaService;
  private readonly accounts: StaffAccountsService;
  private readonly access: AccessService;
  private readonly authz: AuthzService;
  private readonly audit: AuditService;
  private readonly events: DomainEventBus;

  constructor(
    prisma: PrismaService,
    accounts: StaffAccountsService,
    access: AccessService,
    authz: AuthzService,
    audit: AuditService,
    events: DomainEventBus,
  ) {
    this.prisma = prisma;
    this.accounts = accounts;
    this.access = access;
    this.authz = authz;
    this.audit = audit;
    this.events = events;
  }

  onModuleInit(): void {
    this.events.subscribe("staff.access-changed", (event) =>
      this.accounts.bumpPermissionsVersion(event.staffIds),
    );
  }

  // ── Reads ───────────────────────────────────────────────────────────────────────────────────────────

  async list(principal: Principal, query: PageQuery & { q?: string; status?: StaffStatus[] }) {
    const filter = this.authz.scopeFilter(principal, "rbac.users.read");
    const scoped: Prisma.StaffAccountWhereInput[] = [];
    if (!filter.allow.global) {
      const any: Prisma.StaffAccountWhereInput[] = [];
      if (filter.allow.departmentIds.length > 0)
        any.push({ departmentId: { in: [...filter.allow.departmentIds] } });
      if (filter.allow.ownedBySelf) any.push({ id: principal.id });
      scoped.push(any.length > 0 ? { OR: any } : { id: { in: [] } });
    }
    if (filter.deny.departmentIds.length > 0)
      scoped.push({ NOT: { departmentId: { in: [...filter.deny.departmentIds] } } });
    const where: Prisma.StaffAccountWhereInput = {
      AND: [
        ...scoped,
        ...(query.status ? [{ status: { in: query.status } }] : []),
        ...(query.q
          ? [
              {
                OR: [
                  { email: { contains: query.q, mode: "insensitive" as const } },
                  { fullName: { contains: query.q, mode: "insensitive" as const } },
                ],
              },
            ]
          : []),
      ],
    };
    const [rows, total] = await Promise.all([
      this.prisma.client.staffAccount.findMany({
        where,
        include: { department: true },
        orderBy: [{ fullName: "asc" }, { id: "asc" }],
        ...pageWindow(query),
      }),
      this.prisma.client.staffAccount.count({ where }),
    ]);
    const superAdmins = new Set(await this.access.superAdminStaffIds());
    return {
      items: rows.map((row) => ({ ...publicStaff(row), isSuperAdmin: superAdmins.has(row.id) })),
      total,
    };
  }

  async detail(principal: Principal, staffId: string) {
    const staff = await this.loadVisible(principal, staffId, "rbac.users.read");
    const access = await this.access.listAccess(staffId);
    const grantSet = await this.authz.loadGrantSet(staffId, {
      active: staff.status === "ACTIVE",
      mfaSatisfied: true,
    });
    return {
      ...publicStaff(staff),
      isSuperAdmin: grantSet.isSuperAdmin,
      mfaRequired: await this.authz.mfaRequired(staffId),
      roles: access.assignments.map((assignment) => ({
        assignmentId: assignment.id,
        role: assignment.role,
        reason: assignment.reason,
        effectiveFrom: assignment.effectiveFrom,
        effectiveTo: assignment.effectiveTo,
        assignedById: assignment.assignedById,
      })),
      overrides: access.overrides.map((override) => ({
        id: override.id,
        permissionKey: override.permission.key,
        effect: override.effect,
        scopeType: override.scopeType,
        ids: (override.scopeConstraint as { ids?: string[] } | null)?.ids ?? null,
        reason: override.reason,
        expiresAt: override.expiresAt,
      })),
      scopes: access.scopes.map((scope) => ({
        id: scope.id,
        scopeType: scope.scopeType,
        scopeId: scope.scopeId,
      })),
    };
  }

  /** Permission preview (ADM-09): what the staff member can do now, and why. */
  async effectivePermissions(principal: Principal, staffId: string) {
    const staff = await this.loadVisible(principal, staffId, "rbac.users.read");
    const set = await this.authz.loadGrantSet(staffId, {
      active: staff.status === "ACTIVE",
      mfaSatisfied: true,
    });
    return {
      staffId,
      active: staff.status === "ACTIVE",
      isSuperAdmin: set.isSuperAdmin,
      roleKeys: set.roleKeys,
      scopes: set.scopes,
      permissions: PERMISSIONS.map((permission) => {
        const decision = evaluate(set, permission.key);
        return {
          key: permission.key,
          riskLevel: permission.riskLevel,
          allowed: decision.allowed,
          reason: decision.reason,
          sources: decision.matched.map((grant) => ({
            ...grant.source,
            scopeType: grant.scopeType,
            ids: grant.ids ?? null,
          })),
          area: decision.filter?.allow ?? null,
        };
      }),
    };
  }

  /** Single decision with an explanation, optionally against a resource (ADM-09 "check"). */
  async check(
    principal: Principal,
    input: { staffId: string; permissionKey: string; resource?: ResourceRef },
  ) {
    const staff = await this.loadVisible(principal, input.staffId, "rbac.users.read");
    if (!getPermission(input.permissionKey))
      throw new ApiException(ErrorCode.NOT_FOUND, { message: "Unknown permission." });
    const set = await this.authz.loadGrantSet(input.staffId, {
      active: staff.status === "ACTIVE",
      mfaSatisfied: true,
    });
    const decision = evaluate(set, input.permissionKey, input.resource);
    return {
      ...decision,
      matched: decision.matched.map((grant) => ({
        ...grant.source,
        scopeType: grant.scopeType,
        ids: grant.ids ?? null,
      })),
    };
  }

  // ── Profile and status ──────────────────────────────────────────────────────────────────────────────

  async updateProfile(
    principal: Principal,
    context: RequestContext,
    staffId: string,
    input: { fullName?: string; departmentId?: string | null; reason: string },
  ) {
    this.assertNotSelf(principal, staffId);
    const updated = await this.prisma.client.$transaction(async (tx) => {
      const staff = await this.loadVisible(principal, staffId, "rbac.users.manage", tx);
      await this.assertMayActOn(principal, staffId, tx);
      if (input.departmentId) {
        const department = await tx.staffDepartment.findUnique({ where: { id: input.departmentId } });
        if (!department)
          throw new ApiException(ErrorCode.VALIDATION_FAILED, {
            fields: { departmentId: "Unknown department" },
            details: [{ path: "departmentId", message: "Unknown department" }],
          });
      }
      const next = await tx.staffAccount.update({
        where: { id: staffId },
        data: {
          ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
          ...(input.departmentId !== undefined ? { departmentId: input.departmentId } : {}),
        },
        include: { department: true },
      });
      await this.audit.record(
        context,
        {
          action: "staff.profile_updated",
          targetType: "staff",
          targetId: staffId,
          permissionKey: "rbac.users.manage",
          before: publicStaff(staff),
          after: publicStaff(next),
          reason: input.reason,
        },
        tx,
      );
      return next;
    });
    return publicStaff(updated);
  }

  async changeStatus(
    principal: Principal,
    context: RequestContext,
    staffId: string,
    action: "suspend" | "reactivate" | "deactivate",
    reason: string,
  ) {
    this.assertNotSelf(principal, staffId);
    const transitions: Record<typeof action, { from: StaffStatus[]; to: StaffStatus }> = {
      suspend: { from: ["ACTIVE", "INVITED"], to: "SUSPENDED" },
      reactivate: { from: ["SUSPENDED"], to: "ACTIVE" },
      deactivate: { from: ["ACTIVE", "INVITED", "SUSPENDED"], to: "DEACTIVATED" },
    };
    const { from, to } = transitions[action];
    const updated = await this.prisma.client.$transaction(async (tx) => {
      const staff = await this.loadVisible(principal, staffId, "rbac.users.manage", tx);
      await this.assertMayActOn(principal, staffId, tx);
      if (!from.includes(staff.status as StaffStatus)) {
        throw new ApiException(ErrorCode.INVALID_TRANSITION, {
          message: `A ${staff.status.toLowerCase()} account cannot be ${action}d.`,
        });
      }
      if (action === "reactivate" && !staff.passwordHash) {
        throw new ApiException(ErrorCode.INVALID_TRANSITION, {
          message: "This account never accepted its invitation.",
        });
      }
      if (to !== "ACTIVE") await this.assertNotLastSuperAdmin(tx, staffId);
      const next = await this.accounts.setStatus(tx, staffId, to, reason);
      await this.audit.record(
        context,
        {
          action: `staff.${action}d`,
          targetType: "staff",
          targetId: staffId,
          permissionKey: "rbac.users.manage",
          before: { status: staff.status },
          after: { status: to },
          reason,
        },
        tx,
      );
      return next;
    });
    await this.events.publish("staff.access-changed", {
      staffIds: [staffId],
      reduced: to !== "ACTIVE",
      reason: `STAFF_${action.toUpperCase()}`,
    });
    return publicStaff(updated);
  }

  // ── Roles, overrides and scopes ─────────────────────────────────────────────────────────────────────

  async assignRole(
    principal: Principal,
    context: RequestContext,
    staffId: string,
    input: { roleId: string; reason: string; effectiveTo?: Date },
    tx?: PrismaTx,
  ) {
    this.assertNotSelf(principal, staffId);
    const run = async (db: PrismaTx) => {
      await this.loadVisible(principal, staffId, "rbac.roles.assign", db);
      await this.assertMayActOn(principal, staffId, db);
      await this.assertRoleWithinCeiling(principal, input.roleId, db);
      const assignment = await this.access.assignRole(db, {
        staffId,
        roleId: input.roleId,
        reason: input.reason,
        effectiveTo: input.effectiveTo,
        actorId: principal.id,
      });
      await this.audit.record(
        context,
        {
          action: "staff.role_assigned",
          targetType: "staff",
          targetId: staffId,
          permissionKey: "rbac.roles.assign",
          after: {
            assignmentId: assignment.id,
            role: assignment.role.key,
            effectiveTo: assignment.effectiveTo,
          },
          reason: input.reason,
        },
        db,
      );
      return assignment;
    };
    // Inside a caller's transaction (staff invitation) the caller publishes after commit.
    if (tx) return run(tx);
    const assignment = await this.prisma.client.$transaction(run);
    await this.events.publish("staff.access-changed", {
      staffIds: [staffId],
      reduced: false,
      reason: "ROLE_ASSIGNED",
    });
    return assignment;
  }

  async revokeRole(
    principal: Principal,
    context: RequestContext,
    staffId: string,
    assignmentId: string,
    reason: string,
  ) {
    this.assertNotSelf(principal, staffId);
    const revoked = await this.prisma.client.$transaction(async (tx) => {
      await this.loadVisible(principal, staffId, "rbac.roles.assign", tx);
      await this.assertMayActOn(principal, staffId, tx);
      const assignment = await this.access.getActiveAssignment(tx, staffId, assignmentId);
      await this.assertRoleWithinCeiling(principal, assignment.roleId, tx);
      if (assignment.role.isSuperAdmin) await this.assertNotLastSuperAdmin(tx, staffId);
      const next = await this.access.revokeAssignment(tx, assignmentId, { reason, actorId: principal.id });
      await this.audit.record(
        context,
        {
          action: "staff.role_revoked",
          targetType: "staff",
          targetId: staffId,
          permissionKey: "rbac.roles.assign",
          before: { assignmentId, role: assignment.role.key },
          reason,
        },
        tx,
      );
      return next;
    });
    await this.events.publish("staff.access-changed", {
      staffIds: [staffId],
      reduced: true,
      reason: "ROLE_REVOKED",
    });
    return revoked;
  }

  async addOverride(
    principal: Principal,
    context: RequestContext,
    staffId: string,
    input: {
      permissionKey: string;
      effect: "ALLOW" | "DENY";
      scopeType: ScopeType;
      ids?: string[];
      reason: string;
      expiresAt?: Date;
    },
  ) {
    this.assertNotSelf(principal, staffId);
    const override = await this.prisma.client.$transaction(async (tx) => {
      await this.loadVisible(principal, staffId, "rbac.overrides.manage", tx);
      await this.assertMayActOn(principal, staffId, tx);
      this.authz.assertWithinCeiling(principal, [
        {
          permissionKey: input.permissionKey,
          scopeType: input.scopeType,
          ...(input.ids ? { ids: input.ids } : {}),
        },
      ]);
      const created = await this.access.addOverride(tx, { staffId, ...input, actorId: principal.id });
      await this.audit.record(
        context,
        {
          action: "staff.override_added",
          targetType: "staff",
          targetId: staffId,
          permissionKey: "rbac.overrides.manage",
          after: {
            overrideId: created.id,
            permissionKey: input.permissionKey,
            effect: input.effect,
            scopeType: input.scopeType,
            ids: input.ids ?? null,
            expiresAt: input.expiresAt ?? null,
          },
          reason: input.reason,
        },
        tx,
      );
      return created;
    });
    await this.events.publish("staff.access-changed", {
      staffIds: [staffId],
      reduced: input.effect === "DENY",
      reason: "OVERRIDE_ADDED",
    });
    return override;
  }

  async revokeOverride(
    principal: Principal,
    context: RequestContext,
    staffId: string,
    overrideId: string,
    reason: string,
  ) {
    this.assertNotSelf(principal, staffId);
    let effect = "ALLOW";
    const revoked = await this.prisma.client.$transaction(async (tx) => {
      await this.loadVisible(principal, staffId, "rbac.overrides.manage", tx);
      await this.assertMayActOn(principal, staffId, tx);
      const override = await this.access.getActiveOverride(tx, staffId, overrideId);
      effect = override.effect;
      const ids = (override.scopeConstraint as { ids?: string[] } | null)?.ids;
      this.authz.assertWithinCeiling(principal, [
        {
          permissionKey: override.permission.key,
          scopeType: override.scopeType as ScopeType,
          ...(ids ? { ids } : {}),
        },
      ]);
      const next = await this.access.revokeOverride(tx, overrideId, principal.id);
      await this.audit.record(
        context,
        {
          action: "staff.override_revoked",
          targetType: "staff",
          targetId: staffId,
          permissionKey: "rbac.overrides.manage",
          before: {
            overrideId,
            permissionKey: override.permission.key,
            effect: override.effect,
            scopeType: override.scopeType,
          },
          reason,
        },
        tx,
      );
      return next;
    });
    // Removing an ALLOW takes access away; removing a DENY gives it back.
    await this.events.publish("staff.access-changed", {
      staffIds: [staffId],
      reduced: effect === "ALLOW",
      reason: "OVERRIDE_REVOKED",
    });
    return revoked;
  }

  async addScope(
    principal: Principal,
    context: RequestContext,
    staffId: string,
    input: { scopeType: AssignableScopeType; scopeId: string; reason: string },
  ) {
    this.assertNotSelf(principal, staffId);
    const scope = await this.prisma.client.$transaction(async (tx) => {
      await this.loadVisible(principal, staffId, "rbac.scopes.manage", tx);
      await this.assertMayActOn(principal, staffId, tx);
      this.assertScopeWithinCeiling(principal, input.scopeType, input.scopeId);
      if (
        input.scopeType === "DEPARTMENT" &&
        !(await tx.staffDepartment.findUnique({ where: { id: input.scopeId } }))
      ) {
        throw new ApiException(ErrorCode.VALIDATION_FAILED, {
          fields: { scopeId: "Unknown department" },
          details: [{ path: "scopeId", message: "Unknown department" }],
        });
      }
      const created = await this.access.addScope(tx, {
        staffId,
        scopeType: input.scopeType,
        scopeId: input.scopeId,
        actorId: principal.id,
      });
      await this.audit.record(
        context,
        {
          action: "staff.scope_added",
          targetType: "staff",
          targetId: staffId,
          permissionKey: "rbac.scopes.manage",
          after: { scopeType: input.scopeType, scopeId: input.scopeId },
          reason: input.reason,
        },
        tx,
      );
      return created;
    });
    await this.events.publish("staff.access-changed", {
      staffIds: [staffId],
      reduced: false,
      reason: "SCOPE_ADDED",
    });
    return scope;
  }

  async revokeScope(
    principal: Principal,
    context: RequestContext,
    staffId: string,
    scopeRowId: string,
    reason: string,
  ) {
    this.assertNotSelf(principal, staffId);
    const revoked = await this.prisma.client.$transaction(async (tx) => {
      await this.loadVisible(principal, staffId, "rbac.scopes.manage", tx);
      await this.assertMayActOn(principal, staffId, tx);
      const scope = await this.access.getActiveScope(tx, staffId, scopeRowId);
      this.assertScopeWithinCeiling(principal, scope.scopeType as AssignableScopeType, scope.scopeId);
      const next = await this.access.revokeScope(tx, scopeRowId, principal.id);
      await this.audit.record(
        context,
        {
          action: "staff.scope_revoked",
          targetType: "staff",
          targetId: staffId,
          permissionKey: "rbac.scopes.manage",
          before: { scopeType: scope.scopeType, scopeId: scope.scopeId },
          reason,
        },
        tx,
      );
      return next;
    });
    await this.events.publish("staff.access-changed", {
      staffIds: [staffId],
      reduced: true,
      reason: "SCOPE_REVOKED",
    });
    return revoked;
  }

  // ── Rules ───────────────────────────────────────────────────────────────────────────────────────────

  /** Loads a staff account the principal may see for `permissionKey`; 404 when missing or out of scope. */
  async loadVisible(principal: Principal, staffId: string, permissionKey: string, tx?: PrismaTx) {
    const staff = await this.accounts.findById(staffId, tx);
    if (!staff) throw new ApiException(ErrorCode.NOT_FOUND, { message: "Staff member not found." });
    this.authz.assertScope(principal, permissionKey, resourceOf(staff));
    return staff;
  }

  assertNotSelf(principal: Principal, staffId: string): void {
    if (principal.id === staffId) {
      const message = "You cannot change your own access or account status.";
      throw new ApiException(ErrorCode.FORBIDDEN, {
        message,
        details: [{ path: "", message, code: "SELF_ACTION" }],
      });
    }
  }

  /** Only a Super Admin may act on a Super Admin. */
  async assertMayActOn(principal: Principal, staffId: string, tx?: PrismaTx): Promise<void> {
    if (principal.isSuperAdmin) return;
    const superAdmins = await this.access.superAdminStaffIds(tx);
    if (superAdmins.includes(staffId))
      this.authz.assertSuperAdmin(principal, "Only a Super Admin can change a Super Admin.");
  }

  private async assertRoleWithinCeiling(principal: Principal, roleId: string, tx: PrismaTx): Promise<void> {
    const { isSuperAdmin, requests } = await this.access.roleGrantRequests(roleId, tx);
    if (isSuperAdmin)
      this.authz.assertSuperAdmin(principal, "Only a Super Admin can grant or revoke Super Admin.");
    this.authz.assertWithinCeiling(principal, requests);
  }

  /** A scope ID can be handed out only by someone who has it, or who manages scopes globally. */
  private assertScopeWithinCeiling(
    principal: Principal,
    scopeType: AssignableScopeType,
    scopeId: string,
  ): void {
    const set = this.authz.grantSetOf(principal);
    if (set.isSuperAdmin) return;
    const globalManager = set.allows.some(
      (grant) => grant.permissionKey === "rbac.scopes.manage" && grant.scopeType === "GLOBAL",
    );
    if (globalManager || set.scopes[scopeType].includes(scopeId)) return;
    throw new ApiException(ErrorCode.FORBIDDEN, {
      message: "You can only assign scopes that you hold yourself.",
      details: [{ path: "scopeId", message: "outside your delegation ceiling", code: "DELEGATION_CEILING" }],
    });
  }

  /**
   * ADR-007 §4: the last active Super Admin cannot be suspended, deactivated or demoted. Every Super Admin
   * row is locked (FOR UPDATE) first, so two concurrent demotions cannot both pass the count.
   */
  async assertNotLastSuperAdmin(tx: PrismaTx, staffId: string): Promise<void> {
    const superAdmins = await this.access.superAdminStaffIds(tx);
    if (!superAdmins.includes(staffId)) return;
    const locked = await this.accounts.lockForUpdate(tx, superAdmins);
    const others = locked.filter((row) => row.id !== staffId && row.status === "ACTIVE");
    if (others.length === 0) {
      const message = "This is the last active Super Admin. Make someone else a Super Admin first.";
      throw new ApiException(ErrorCode.CONFLICT, {
        message,
        details: [{ path: "", message, code: "LAST_SUPER_ADMIN" }],
      });
    }
  }
}

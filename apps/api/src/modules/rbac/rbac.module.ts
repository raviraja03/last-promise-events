import { Module } from "@nestjs/common";

import { AuditModule } from "../audit/index.js";
import { AccessService } from "./access.service.js";
import { AuthzService } from "./authz.service.js";
import { PermissionGuard } from "./permission.guard.js";
import { RolesController } from "./roles.controller.js";
import { RolesService } from "./roles.service.js";

/**
 * RBAC: what a staff member may do (ADR-007).
 *
 * Phase 4 (now): code-owned permission registry, 10 seeded role templates (no grants until D9), the pure
 *   evaluator (deny by default, explicit deny wins, scopes, Super Admin flag), AuthzService (grant sets,
 *   resource scope checks, list filters, delegation ceiling), AccessService primitives, role management
 *   endpoints and the global PermissionGuard.
 * Owns: permissions, roles, role_permissions, staff_role_assignments, staff_permission_overrides,
 *   staff_access_scopes.
 * Depends on: audit. Emits `staff.access-changed`.
 */
@Module({
  imports: [AuditModule],
  controllers: [RolesController],
  providers: [AuthzService, AccessService, RolesService, PermissionGuard],
  exports: [AuthzService, AccessService, PermissionGuard],
})
export class RbacModule {}

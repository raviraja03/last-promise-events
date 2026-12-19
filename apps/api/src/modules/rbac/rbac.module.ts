import { Module } from "@nestjs/common";

import { PermissionGuard } from "./permission.guard.js";

/**
 * RBAC: what the caller may do (ADR-007).
 *
 * Phase 3 (now): `@RequirePermission()`, the permission-key format check and the deny-by-default
 *   PermissionGuard.
 * Later (execution-plan Phase 2): permission catalogue, roles, overrides, access scopes and
 *   departments, with session revocation on role change.
 * Owns (future): permissions, roles, role_permissions, user_roles, user_permission_overrides,
 *   access_scopes, departments.
 */
@Module({ providers: [PermissionGuard], exports: [PermissionGuard] })
export class RbacModule {}

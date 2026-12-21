import { Module } from "@nestjs/common";

import { AuditModule } from "../audit/index.js";
import { RbacModule } from "../rbac/index.js";
import { DepartmentsController } from "./departments.controller.js";
import { StaffAccountsService } from "./staff-accounts.service.js";
import { StaffAdminService } from "./staff-admin.service.js";
import { StaffController } from "./staff.controller.js";

/**
 * Users: staff accounts and their administration (ADM-03..11).
 *
 * Phase 4 (now): staff accounts and departments, the staff admin endpoints (list, detail, permission
 *   preview, profile, suspend/reactivate/deactivate, role assignment, overrides, scopes) with the
 *   self-action, Super-Admin-only, delegation-ceiling and last-Super-Admin rules.
 * Later: customer accounts move here when the customer API is ported (D8). The website's `users`
 *   table is untouched: staff are separate accounts (D22).
 * Owns: staff_accounts, staff_departments.
 * Depends on: rbac, audit. Emits and handles `staff.access-changed` (bumps permissions_version).
 */
@Module({
  imports: [AuditModule, RbacModule],
  controllers: [StaffController, DepartmentsController],
  providers: [StaffAccountsService, StaffAdminService],
  exports: [StaffAccountsService, StaffAdminService],
})
export class UsersModule {}

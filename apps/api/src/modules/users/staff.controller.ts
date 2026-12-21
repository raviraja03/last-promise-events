import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { z } from "zod";

import {
  Ctx,
  CurrentPrincipal,
  type Principal,
  type RequestContext,
  RequirePermission,
} from "../../common/auth/index.js";
import { ApiResult } from "../../common/http/envelope.js";
import { enumListFilter, pageMeta, pageQuerySchema, searchSchema } from "../../common/pagination/index.js";
import { ASSIGNABLE_SCOPE_TYPES, grantSchema, reasonSchema } from "../rbac/index.js";
import { StaffAdminService } from "./staff-admin.service.js";

const idParam = z.object({ id: z.uuid() });
const childParam = z.object({ id: z.uuid(), childId: z.uuid() });
const reasonBody = z.object({ reason: reasonSchema });
/** ISO 8601 with offset (JSON has no date type); converted to a Date in the handler. */
const futureDate = z.iso
  .datetime({ offset: true })
  .refine((value) => Date.parse(value) > Date.now(), "Must be in the future");
const toDate = (value: string | undefined) => (value === undefined ? undefined : new Date(value));

const listSchema = pageQuerySchema.extend({
  q: searchSchema,
  status: enumListFilter(["INVITED", "ACTIVE", "SUSPENDED", "DEACTIVATED"]),
});
const profileSchema = z.object({
  fullName: z.string().trim().min(2).max(160).optional(),
  departmentId: z.uuid().nullable().optional(),
  reason: reasonSchema,
});
const assignRoleSchema = z.object({
  roleId: z.uuid(),
  reason: reasonSchema,
  effectiveTo: futureDate.optional(),
});
const overrideSchema = grantSchema.extend({
  effect: z.enum(["ALLOW", "DENY"]),
  reason: reasonSchema,
  expiresAt: futureDate.optional(),
});
const scopeSchema = z.object({
  scopeType: z.enum(ASSIGNABLE_SCOPE_TYPES),
  scopeId: z.string().trim().min(1).max(64),
  reason: reasonSchema,
});
const checkSchema = z.object({
  permissionKey: z.string().trim().max(100),
  resource: z
    .object({
      departmentId: z.string().max(64).optional(),
      cityId: z.string().max(64).optional(),
      eventId: z.string().max(64).optional(),
      assigneeId: z.string().max(64).optional(),
      ownerId: z.string().max(64).optional(),
    })
    .optional(),
});

@ApiTags("staff")
@ApiBearerAuth("session")
@Controller({ path: "admin/staff", version: "1" })
export class StaffController {
  private readonly staff: StaffAdminService;

  constructor(staff: StaffAdminService) {
    this.staff = staff;
  }

  @Get()
  @RequirePermission("rbac.users.read")
  @ApiOperation({ summary: "List staff (scope-filtered)" })
  async list(
    @CurrentPrincipal() principal: Principal,
    @Query({ schema: listSchema }) query: z.output<typeof listSchema>,
  ) {
    const { items, total } = await this.staff.list(principal, query);
    return new ApiResult(items, pageMeta(query, total));
  }

  @Get(":id")
  @RequirePermission("rbac.users.read")
  @ApiOperation({ summary: "A staff member with roles, overrides and scopes" })
  detail(
    @CurrentPrincipal() principal: Principal,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
  ) {
    return this.staff.detail(principal, params.id);
  }

  @Get(":id/effective-permissions")
  @RequirePermission("rbac.users.read")
  @ApiOperation({ summary: "Permission preview: effective grants, scopes and their sources" })
  effective(
    @CurrentPrincipal() principal: Principal,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
  ) {
    return this.staff.effectivePermissions(principal, params.id);
  }

  @Post(":id/permission-check")
  @HttpCode(200)
  @RequirePermission("rbac.users.read")
  @ApiOperation({ summary: "Permission preview: one decision, optionally for a resource, with the reason" })
  check(
    @CurrentPrincipal() principal: Principal,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: checkSchema }) body: z.output<typeof checkSchema>,
  ) {
    return this.staff.check(principal, {
      staffId: params.id,
      permissionKey: body.permissionKey,
      resource: body.resource,
    });
  }

  @Patch(":id")
  @RequirePermission("rbac.users.manage")
  @ApiOperation({ summary: "Change a staff member's name or department" })
  update(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: profileSchema }) body: z.output<typeof profileSchema>,
  ) {
    return this.staff.updateProfile(principal, context, params.id, body);
  }

  @Post(":id/suspend")
  @HttpCode(200)
  @RequirePermission("rbac.users.manage")
  @ApiOperation({ summary: "Suspend (revokes sessions; last Super Admin protected)" })
  suspend(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: reasonBody }) body: z.output<typeof reasonBody>,
  ) {
    return this.staff.changeStatus(principal, context, params.id, "suspend", body.reason);
  }

  @Post(":id/reactivate")
  @HttpCode(200)
  @RequirePermission("rbac.users.manage")
  @ApiOperation({ summary: "Reactivate a suspended account" })
  reactivate(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: reasonBody }) body: z.output<typeof reasonBody>,
  ) {
    return this.staff.changeStatus(principal, context, params.id, "reactivate", body.reason);
  }

  @Post(":id/deactivate")
  @HttpCode(200)
  @RequirePermission("rbac.users.manage")
  @ApiOperation({ summary: "Deactivate permanently (revokes sessions; last Super Admin protected)" })
  deactivate(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: reasonBody }) body: z.output<typeof reasonBody>,
  ) {
    return this.staff.changeStatus(principal, context, params.id, "deactivate", body.reason);
  }

  @Post(":id/roles")
  @RequirePermission("rbac.roles.assign")
  @ApiOperation({ summary: "Assign a role (delegation ceiling; only a Super Admin grants Super Admin)" })
  assignRole(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: assignRoleSchema }) body: z.output<typeof assignRoleSchema>,
  ) {
    return this.staff.assignRole(principal, context, params.id, {
      ...body,
      effectiveTo: toDate(body.effectiveTo),
    });
  }

  @Post(":id/roles/:childId/revoke")
  @HttpCode(200)
  @RequirePermission("rbac.roles.assign")
  @ApiOperation({ summary: "Revoke a role assignment (revokes sessions; last Super Admin protected)" })
  revokeRole(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: childParam }) params: z.output<typeof childParam>,
    @Body({ schema: reasonBody }) body: z.output<typeof reasonBody>,
  ) {
    return this.staff.revokeRole(principal, context, params.id, params.childId, body.reason);
  }

  @Post(":id/overrides")
  @RequirePermission("rbac.overrides.manage")
  @ApiOperation({ summary: "Add an ALLOW or DENY override (reason required; optional expiry)" })
  addOverride(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: overrideSchema }) body: z.output<typeof overrideSchema>,
  ) {
    return this.staff.addOverride(principal, context, params.id, {
      ...body,
      expiresAt: toDate(body.expiresAt),
    });
  }

  @Post(":id/overrides/:childId/revoke")
  @HttpCode(200)
  @RequirePermission("rbac.overrides.manage")
  @ApiOperation({ summary: "Revoke an override" })
  revokeOverride(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: childParam }) params: z.output<typeof childParam>,
    @Body({ schema: reasonBody }) body: z.output<typeof reasonBody>,
  ) {
    return this.staff.revokeOverride(principal, context, params.id, params.childId, body.reason);
  }

  @Post(":id/scopes")
  @RequirePermission("rbac.scopes.manage")
  @ApiOperation({ summary: "Assign a department, city or event scope" })
  addScope(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: scopeSchema }) body: z.output<typeof scopeSchema>,
  ) {
    return this.staff.addScope(principal, context, params.id, body);
  }

  @Post(":id/scopes/:childId/revoke")
  @HttpCode(200)
  @RequirePermission("rbac.scopes.manage")
  @ApiOperation({ summary: "Revoke a scope (revokes sessions)" })
  revokeScope(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: childParam }) params: z.output<typeof childParam>,
    @Body({ schema: reasonBody }) body: z.output<typeof reasonBody>,
  ) {
    return this.staff.revokeScope(principal, context, params.id, params.childId, body.reason);
  }
}

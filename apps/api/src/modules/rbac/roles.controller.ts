import { Body, Controller, Get, Param, Patch, Post, Put } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { z } from "zod";

import {
  Ctx,
  CurrentPrincipal,
  type Principal,
  type RequestContext,
  RequirePermission,
} from "../../common/auth/index.js";
import { SCOPE_TYPES } from "./evaluator.js";
import { PERMISSIONS } from "./permission-registry.js";
import { RolesService } from "./roles.service.js";

export const reasonSchema = z.string().trim().min(5, "Give a reason (at least 5 characters)").max(500);
const idParam = z.object({ id: z.uuid() });

const createRoleSchema = z.object({
  key: z
    .string()
    .trim()
    .regex(/^[a-z][a-z0-9_]{1,59}$/, "Use lower-case letters, digits and underscores"),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(500).optional(),
  reason: reasonSchema,
});

const updateRoleSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    description: z.string().trim().max(500).nullable().optional(),
    status: z.enum(["ACTIVE", "ARCHIVED"]).optional(),
    reason: reasonSchema,
  })
  .refine(
    (value) => value.name !== undefined || value.description !== undefined || value.status !== undefined,
    {
      message: "Change at least one field",
      path: ["name"],
    },
  );

export const grantSchema = z.object({
  permissionKey: z.string().trim().max(100),
  scopeType: z.enum(SCOPE_TYPES),
  ids: z.array(z.string().trim().min(1).max(64)).min(1).max(100).optional(),
});

const replaceGrantsSchema = z.object({
  grants: z.array(grantSchema).max(500),
  reason: reasonSchema,
});

@ApiTags("rbac")
@ApiBearerAuth("session")
@Controller({ path: "admin", version: "1" })
export class RolesController {
  private readonly roles: RolesService;

  constructor(roles: RolesService) {
    this.roles = roles;
  }

  @Get("permissions")
  @RequirePermission("rbac.roles.read")
  @ApiOperation({ summary: "The permission registry" })
  permissions() {
    return PERMISSIONS;
  }

  @Get("roles")
  @RequirePermission("rbac.roles.read")
  @ApiOperation({ summary: "List roles with grant and assignment counts" })
  list() {
    return this.roles.list();
  }

  @Get("roles/:id")
  @RequirePermission("rbac.roles.read")
  @ApiOperation({ summary: "A role and its grants" })
  get(@Param({ schema: idParam }) params: z.output<typeof idParam>) {
    return this.roles.get(params.id);
  }

  @Post("roles")
  @RequirePermission("rbac.roles.manage")
  @ApiOperation({ summary: "Create a custom role (no grants)" })
  create(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Body({ schema: createRoleSchema }) body: z.output<typeof createRoleSchema>,
  ) {
    return this.roles.create(principal, context, body);
  }

  @Patch("roles/:id")
  @RequirePermission("rbac.roles.manage")
  @ApiOperation({ summary: "Rename, describe, archive or restore a role" })
  update(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: updateRoleSchema }) body: z.output<typeof updateRoleSchema>,
  ) {
    return this.roles.update(principal, context, params.id, body);
  }

  @Put("roles/:id/grants")
  @RequirePermission("rbac.roles.manage")
  @ApiOperation({ summary: "Replace a role's permission grants (delegation ceiling applies)" })
  replaceGrants(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: replaceGrantsSchema }) body: z.output<typeof replaceGrantsSchema>,
  ) {
    return this.roles.replaceGrants(principal, context, params.id, body.grants, body.reason);
  }
}

import { Body, Controller, Get, HttpCode, Param, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { z } from "zod";

import {
  Ctx,
  CurrentPrincipal,
  type Principal,
  type RequestContext,
  RequirePermission,
} from "../../common/auth/index.js";
import { reasonSchema } from "../rbac/index.js";
import { StaffAuthService } from "./staff-auth.service.js";

const idParam = z.object({ id: z.uuid() });
const inviteSchema = z.object({
  email: z.email().max(320),
  fullName: z.string().trim().min(2).max(160),
  departmentId: z.uuid().nullable().optional(),
  roleIds: z.array(z.uuid()).max(10).default([]),
  reason: reasonSchema,
});
const reasonBody = z.object({ reason: reasonSchema });
const revokeSchema = z.object({ sessionId: z.uuid().optional(), reason: reasonSchema });

/** Admin actions on staff identity: invitations, sessions and MFA (ADM-03, ADM-11). */
@ApiTags("staff")
@ApiBearerAuth("session")
@Controller({ path: "admin/staff", version: "1" })
export class StaffAccessController {
  private readonly auth: StaffAuthService;

  constructor(auth: StaffAuthService) {
    this.auth = auth;
  }

  @Post("invitations")
  @RequirePermission("rbac.users.invite")
  @ApiOperation({
    summary: "Invite a staff member (roles need rbac.roles.assign and the delegation ceiling)",
  })
  invite(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Body({ schema: inviteSchema }) body: z.output<typeof inviteSchema>,
  ) {
    return this.auth.invite(principal, context, body);
  }

  @Post(":id/invitation/resend")
  @HttpCode(200)
  @RequirePermission("rbac.users.invite")
  @ApiOperation({ summary: "Send a new invitation link (the previous one stops working)" })
  resend(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: reasonBody }) body: z.output<typeof reasonBody>,
  ) {
    return this.auth.resendInvitation(principal, context, params.id, body.reason);
  }

  @Get(":id/sessions")
  @RequirePermission("rbac.users.read")
  @ApiOperation({ summary: "A staff member's live sessions" })
  sessions(
    @CurrentPrincipal() principal: Principal,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
  ) {
    return this.auth.listStaffSessions(principal, params.id);
  }

  @Post(":id/sessions/revoke")
  @HttpCode(200)
  @RequirePermission("rbac.sessions.revoke")
  @ApiOperation({ summary: "Force sign-out: one session, or all when sessionId is omitted" })
  revokeSessions(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: revokeSchema }) body: z.output<typeof revokeSchema>,
  ) {
    return this.auth.revokeStaffSessions(principal, context, params.id, body);
  }

  @Post(":id/mfa/reset")
  @HttpCode(200)
  @RequirePermission("rbac.users.mfa_reset")
  @ApiOperation({ summary: "Reset MFA (Super Admin only, never your own); revokes sessions" })
  resetMfa(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: reasonBody }) body: z.output<typeof reasonBody>,
  ) {
    return this.auth.resetMfa(principal, context, params.id, body.reason);
  }
}

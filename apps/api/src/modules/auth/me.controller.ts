import { Controller, Get, HttpCode, Param, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { z } from "zod";

import {
  Ctx,
  CurrentPrincipal,
  type Principal,
  type RequestContext,
  SelfService,
} from "../../common/auth/index.js";
import { StaffAuthService } from "./staff-auth.service.js";

const idParam = z.object({ id: z.uuid() });

/** The signed-in staff member's own sessions (ADR-006 §7: staff can view and revoke their own sessions). */
@ApiTags("staff-auth")
@ApiBearerAuth("session")
@Controller({ path: "admin/me/sessions", version: "1" })
export class MeController {
  private readonly auth: StaffAuthService;

  constructor(auth: StaffAuthService) {
    this.auth = auth;
  }

  @Get()
  @SelfService()
  @ApiOperation({ summary: "Your live sessions" })
  list(@CurrentPrincipal() principal: Principal) {
    return this.auth.listOwnSessions(principal);
  }

  @Post("revoke-others")
  @HttpCode(200)
  @SelfService()
  @ApiOperation({ summary: "Sign out everywhere else" })
  revokeOthers(@CurrentPrincipal() principal: Principal, @Ctx() context: RequestContext) {
    return this.auth.revokeOtherOwnSessions(principal, context);
  }

  @Post(":id/revoke")
  @HttpCode(200)
  @SelfService()
  @ApiOperation({ summary: "Sign out one of your sessions" })
  revoke(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
  ) {
    return this.auth.revokeOwnSession(principal, context, params.id);
  }
}

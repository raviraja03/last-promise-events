import { Body, Controller, Get, HttpCode, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { z } from "zod";

import {
  Ctx,
  CurrentPrincipal,
  type Principal,
  Public,
  type RequestContext,
  SelfService,
} from "../../common/auth/index.js";
import type { IssuedTokens } from "./staff-sessions.service.js";
import { type LoginResult, passwordSchema, StaffAuthService } from "./staff-auth.service.js";

const FIFTEEN_MINUTES = 15 * 60_000;
/** Per client IP, per route (ADR-006: login attempt limits; the account lockout is separate). */
const SIGN_IN_LIMIT = { default: { limit: 10, ttl: FIFTEEN_MINUTES } };
const EMAIL_LIMIT = { default: { limit: 5, ttl: FIFTEEN_MINUTES } };
const REFRESH_LIMIT = { default: { limit: 30, ttl: 60_000 } };

const emailSchema = z.email().max(320);
const tokenSchema = z.string().trim().min(1).max(128);
const loginSchema = z.object({ email: emailSchema, password: z.string().min(1).max(256) });
const verifySchema = z
  .object({
    challengeToken: tokenSchema,
    code: z
      .string()
      .trim()
      .regex(/^\d{6}$/, "Enter the 6-digit code")
      .optional(),
    recoveryCode: z.string().trim().min(10).max(24).optional(),
  })
  .refine((body) => Boolean(body.code) !== Boolean(body.recoveryCode), "Send either code or recoveryCode");
const challengeSchema = z.object({ challengeToken: tokenSchema });
const confirmSchema = z.object({
  challengeToken: tokenSchema,
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Enter the 6-digit code"),
});
const refreshSchema = z.object({ refreshToken: tokenSchema });
const forgotSchema = z.object({ email: emailSchema });
const resetSchema = z.object({ token: tokenSchema, password: passwordSchema });
const changeSchema = z.object({ currentPassword: z.string().min(1).max(256), newPassword: passwordSchema });
const inspectSchema = z.object({ token: tokenSchema });

/** Tokens go to the admin-web BFF (server to server), which keeps them in HttpOnly cookies. */
function tokenBody(tokens: IssuedTokens) {
  return {
    sessionId: tokens.sessionId,
    accessToken: tokens.accessToken,
    accessExpiresAt: tokens.accessExpiresAt,
    refreshToken: tokens.refreshToken,
    idleExpiresAt: tokens.idleExpiresAt,
    absoluteExpiresAt: tokens.absoluteExpiresAt,
  };
}

function loginBody(result: LoginResult) {
  if (result.status === "AUTHENTICATED") {
    return {
      status: result.status,
      ...tokenBody(result.tokens),
      ...(result.recoveryCodes ? { recoveryCodes: result.recoveryCodes } : {}),
    };
  }
  return result;
}

@ApiTags("staff-auth")
@Controller({ path: "admin/auth", version: "1" })
export class AuthController {
  private readonly auth: StaffAuthService;

  constructor(auth: StaffAuthService) {
    this.auth = auth;
  }

  @Post("login")
  @HttpCode(200)
  @Public()
  @Throttle(SIGN_IN_LIMIT)
  @ApiOperation({
    summary: "Password sign-in. Answers AUTHENTICATED, MFA_REQUIRED or MFA_ENROLMENT_REQUIRED",
  })
  async login(
    @Ctx() context: RequestContext,
    @Body({ schema: loginSchema }) body: z.output<typeof loginSchema>,
  ) {
    return loginBody(await this.auth.login(context, body));
  }

  @Post("mfa/verify")
  @HttpCode(200)
  @Public()
  @Throttle(SIGN_IN_LIMIT)
  @ApiOperation({ summary: "Second step: a TOTP code or one recovery code" })
  async verify(
    @Ctx() context: RequestContext,
    @Body({ schema: verifySchema }) body: z.output<typeof verifySchema>,
  ) {
    return loginBody(await this.auth.verifyMfa(context, body));
  }

  @Post("mfa/enrol/start")
  @HttpCode(200)
  @Public()
  @Throttle(SIGN_IN_LIMIT)
  @ApiOperation({ summary: "Mandatory first-time MFA setup: a new TOTP secret and otpauth URI" })
  startEnrolment(@Body({ schema: challengeSchema }) body: z.output<typeof challengeSchema>) {
    return this.auth.startEnrolment(body);
  }

  @Post("mfa/enrol/confirm")
  @HttpCode(200)
  @Public()
  @Throttle(SIGN_IN_LIMIT)
  @ApiOperation({
    summary: "Confirms MFA setup with one code; returns the session and recovery codes (shown once)",
  })
  async confirmEnrolment(
    @Ctx() context: RequestContext,
    @Body({ schema: confirmSchema }) body: z.output<typeof confirmSchema>,
  ) {
    return loginBody(await this.auth.confirmEnrolment(context, body));
  }

  @Post("refresh")
  @HttpCode(200)
  @Public()
  @Throttle(REFRESH_LIMIT)
  @ApiOperation({ summary: "Rotates the refresh token; a reused one revokes the session" })
  async refresh(
    @Ctx() context: RequestContext,
    @Body({ schema: refreshSchema }) body: z.output<typeof refreshSchema>,
  ) {
    return tokenBody(await this.auth.refresh(context, body.refreshToken));
  }

  @Post("logout")
  @HttpCode(200)
  @SelfService()
  @ApiBearerAuth("session")
  @ApiOperation({ summary: "Revokes the current session" })
  logout(@CurrentPrincipal() principal: Principal, @Ctx() context: RequestContext) {
    return this.auth.logout(principal, context);
  }

  @Get("session")
  @SelfService()
  @ApiBearerAuth("session")
  @ApiOperation({ summary: "The signed-in staff member, roles, effective permissions and session expiry" })
  session(@CurrentPrincipal() principal: Principal) {
    return this.auth.currentSession(principal);
  }

  @Post("password/forgot")
  @HttpCode(202)
  @Public()
  @Throttle(EMAIL_LIMIT)
  @ApiOperation({ summary: "Sends a reset link if the account exists; the answer is always the same" })
  forgot(
    @Ctx() context: RequestContext,
    @Body({ schema: forgotSchema }) body: z.output<typeof forgotSchema>,
  ) {
    return this.auth.forgotPassword(context, body);
  }

  @Post("password/reset")
  @HttpCode(200)
  @Public()
  @Throttle(SIGN_IN_LIMIT)
  @ApiOperation({ summary: "Sets a new password from a reset link; revokes every session" })
  reset(@Ctx() context: RequestContext, @Body({ schema: resetSchema }) body: z.output<typeof resetSchema>) {
    return this.auth.resetPassword(context, body);
  }

  @Post("password/change")
  @HttpCode(200)
  @SelfService()
  @ApiBearerAuth("session")
  @Throttle(SIGN_IN_LIMIT)
  @ApiOperation({ summary: "Changes the signed-in staff member's password; revokes every session" })
  change(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Body({ schema: changeSchema }) body: z.output<typeof changeSchema>,
  ) {
    return this.auth.changePassword(principal, context, body);
  }

  @Post("invitations/inspect")
  @HttpCode(200)
  @Public()
  @Throttle(SIGN_IN_LIMIT)
  @ApiOperation({ summary: "The invited e-mail and name for an invitation link" })
  inspect(@Body({ schema: inspectSchema }) body: z.output<typeof inspectSchema>) {
    return this.auth.inspectInvitation(body.token);
  }

  @Post("invitations/accept")
  @HttpCode(200)
  @Public()
  @Throttle(SIGN_IN_LIMIT)
  @ApiOperation({ summary: "Activates an invited account with its first password" })
  accept(@Ctx() context: RequestContext, @Body({ schema: resetSchema }) body: z.output<typeof resetSchema>) {
    return this.auth.acceptInvitation(context, body);
  }
}

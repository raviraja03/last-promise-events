import { Module } from "@nestjs/common";

import { AuditModule } from "../audit/index.js";
import { RbacModule } from "../rbac/index.js";
import { UsersModule } from "../users/index.js";
import { AuthGuard } from "./auth.guard.js";
import { AuthController } from "./auth.controller.js";
import { MeController } from "./me.controller.js";
import { StaffAccessController } from "./staff-access.controller.js";
import { StaffAuthService } from "./staff-auth.service.js";
import { AUTHENTICATOR, StaffAuthenticator } from "./staff-authenticator.js";
import { StaffSessionsService } from "./staff-sessions.service.js";

/**
 * Auth: who is calling (ADR-006, accepted for staff in D22).
 *
 * Phase 4 (now): staff password sign-in (Argon2id; no second factor since D31), opaque 15-minute
 *   access tokens, rotating refresh tokens with reuse detection, idle 30 min / absolute 12 h sessions,
 *   logout and revocation, lockout, password reset, invitation-only onboarding, and the global AuthGuard.
 * Later: customer sign-in (D8) when the customer API is ported.
 * Owns: staff_sessions, staff_refresh_tokens, staff_auth_tokens (staff_mfa_factors and
 *   staff_recovery_codes are unused since D31 and kept, not dropped).
 * Depends on: users, rbac, audit. Handles `staff.access-changed` by revoking sessions (ADR-006 §7).
 */
@Module({
  imports: [AuditModule, RbacModule, UsersModule],
  controllers: [AuthController, StaffAccessController, MeController],
  providers: [
    StaffSessionsService,
    StaffAuthService,
    { provide: AUTHENTICATOR, useClass: StaffAuthenticator },
    AuthGuard,
  ],
  exports: [AUTHENTICATOR, AuthGuard, StaffSessionsService],
})
export class AuthModule {}

import { Module } from "@nestjs/common";

import { AuthGuard } from "./auth.guard.js";
import { AUTHENTICATOR, NoSessionAuthenticator } from "./authenticator.js";

/**
 * Auth: who is calling (ADR-006).
 *
 * Phase 3 (now): the global AuthGuard, `@Public()`, `@CurrentPrincipal()` and the Authenticator seam.
 *   No sessions exist yet: protected routes return 401 (NoSessionAuthenticator). No bypass, no mock.
 * Later (execution-plan Phase 2): OTP and password login, opaque session tokens hashed in
 *   `user_sessions`, refresh, revocation, staff invitations and MFA.
 * Owns (future): user_sessions, refresh_tokens, auth_tokens, mfa_factors, staff_invitations.
 */
@Module({
  providers: [{ provide: AUTHENTICATOR, useClass: NoSessionAuthenticator }, AuthGuard],
  exports: [AUTHENTICATOR, AuthGuard],
})
export class AuthModule {}

// Public API of the auth module. Other modules import from here only (ADR-004).
export { AuthGuard } from "./auth.guard.js";
export { AuthModule } from "./auth.module.js";
export {
  INVITATION_TTL_MS,
  MAX_CHALLENGE_ATTEMPTS,
  MFA_CHALLENGE_TTL_MS,
  MFA_ENROLMENT_TTL_MS,
  PASSWORD_RESET_TTL_MS,
  passwordSchema,
} from "./staff-auth.service.js";
export { AUTHENTICATOR, type Authenticator, StaffAuthenticator } from "./staff-authenticator.js";
export {
  ACCESS_TOKEN_TTL_MS,
  type IssuedTokens,
  REFRESH_REUSE_GRACE_MS,
  SESSION_ABSOLUTE_TTL_MS,
  SESSION_IDLE_TTL_MS,
  StaffSessionsService,
} from "./staff-sessions.service.js";

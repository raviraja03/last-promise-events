import { SetMetadata } from "@nestjs/common";

export const IS_PUBLIC = "lp:is-public";
export const IS_SELF_SERVICE = "lp:is-self-service";

/**
 * Access policies. Every route carries exactly one of:
 * - `@Public()`: no authentication.
 * - `@SelfService()`: any authenticated staff member, acting only on their own account (sign-out, own
 *   sessions, own password). Handlers must use the principal's ID, never an ID from the request.
 * - `@RequirePermission(...)` (rbac module): authenticated and holding every listed permission.
 * A route with none is refused (deny by default, ADR-004); the architecture test enforces it.
 */
export const Public = () => SetMetadata(IS_PUBLIC, true);
export const SelfService = () => SetMetadata(IS_SELF_SERVICE, true);

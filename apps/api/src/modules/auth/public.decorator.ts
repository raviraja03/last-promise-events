import { SetMetadata } from "@nestjs/common";

export const IS_PUBLIC = "lp:is-public";

/**
 * Marks a route (or controller) as needing no authentication. Every route must carry either
 * `@Public()` or `@RequirePermission(...)`; a route with neither is refused (deny by default, ADR-004).
 */
export const Public = () => SetMetadata(IS_PUBLIC, true);

import { createParamDecorator, type ExecutionContext } from "@nestjs/common";

import type { Principal, RequestWithPrincipal } from "./principal.js";

/** The authenticated Principal. Only valid on non-public routes (AuthGuard has run). */
export const CurrentPrincipal = createParamDecorator(
  (_data: unknown, context: ExecutionContext): Principal => {
    const principal = context.switchToHttp().getRequest<RequestWithPrincipal>().principal;
    if (!principal) throw new Error("CurrentPrincipal used on a route without an authenticated principal");
    return principal;
  },
);

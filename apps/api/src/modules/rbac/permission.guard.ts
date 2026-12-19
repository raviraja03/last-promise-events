import { type CanActivate, type ExecutionContext, Injectable, Logger } from "@nestjs/common";
import { Reflector } from "@nestjs/core";

import { ApiException } from "../../common/http/api-exception.js";
import { ErrorCode } from "../../common/http/error-codes.js";
import { IS_PUBLIC, type RequestWithPrincipal } from "../auth/index.js";
import { REQUIRED_PERMISSIONS } from "./require-permission.decorator.js";

/**
 * Global guard 2 of 2: deny by default (ADR-004, ADR-007).
 * - `@Public()` routes pass.
 * - `@RequirePermission(...)` routes pass only if the principal holds every key.
 * - Any other route is refused with 403 and logged: forgetting a decorator fails closed.
 * Scope checks (city, event, department) are added with the RBAC tables in execution-plan Phase 2.
 */
@Injectable()
export class PermissionGuard implements CanActivate {
  private readonly logger = new Logger(PermissionGuard.name);
  private readonly reflector: Reflector;

  constructor(reflector: Reflector) {
    this.reflector = reflector;
  }

  canActivate(context: ExecutionContext): boolean {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean | undefined>(IS_PUBLIC, targets)) return true;

    const required = this.reflector.getAllAndOverride<readonly string[] | undefined>(
      REQUIRED_PERMISSIONS,
      targets,
    );
    if (!required || required.length === 0) {
      this.logger.error(
        `Route ${context.getClass().name}.${context.getHandler().name} has no @Public() or @RequirePermission(); refused`,
      );
      throw new ApiException(ErrorCode.FORBIDDEN);
    }

    const principal = context.switchToHttp().getRequest<RequestWithPrincipal>().principal;
    if (!principal) throw new ApiException(ErrorCode.UNAUTHENTICATED);
    const missing = required.filter((key) => !principal.permissions.has(key));
    if (missing.length > 0) throw new ApiException(ErrorCode.FORBIDDEN);
    return true;
  }
}

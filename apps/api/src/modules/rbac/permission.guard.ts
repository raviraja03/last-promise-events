import { type CanActivate, type ExecutionContext, Injectable, Logger } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";

import {
  ANY_OF_PERMISSIONS,
  IS_PUBLIC,
  IS_SELF_SERVICE,
  REQUIRED_PERMISSIONS,
  requestContextOf,
  type RequestWithPrincipal,
} from "../../common/auth/index.js";
import { ApiException } from "../../common/http/api-exception.js";
import { ErrorCode } from "../../common/http/error-codes.js";
import { AuditService } from "../audit/index.js";

/**
 * Global guard 2 of 2: deny by default (ADR-004, ADR-007).
 * - `@Public()` routes pass.
 * - `@SelfService()` routes pass for any authenticated staff member.
 * - `@RequirePermission(...)` routes pass only if the principal holds every key (at some scope; the
 *   service then checks the resource's scope).
 * - `@RequireAnyPermission(...)` routes (read-only reference data) pass if it holds at least one.
 * - Any other route is refused with 403 and logged: forgetting a decorator fails closed.
 * Refusals of authenticated callers are written to the audit log (privilege-escalation attempts).
 */
@Injectable()
export class PermissionGuard implements CanActivate {
  private readonly logger = new Logger(PermissionGuard.name);
  private readonly reflector: Reflector;
  private readonly audit: AuditService;

  constructor(reflector: Reflector, audit: AuditService) {
    this.reflector = reflector;
    this.audit = audit;
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean | undefined>(IS_PUBLIC, targets)) return true;

    const req = context.switchToHttp().getRequest<Request & RequestWithPrincipal>();
    const principal = req.principal;
    if (this.reflector.getAllAndOverride<boolean | undefined>(IS_SELF_SERVICE, targets)) {
      if (!principal) throw new ApiException(ErrorCode.UNAUTHENTICATED);
      return true;
    }

    const required = this.reflector.getAllAndOverride<readonly string[] | undefined>(
      REQUIRED_PERMISSIONS,
      targets,
    );
    const anyOf = this.reflector.getAllAndOverride<readonly string[] | undefined>(
      ANY_OF_PERMISSIONS,
      targets,
    );
    const route = `${context.getClass().name}.${context.getHandler().name}`;
    if (anyOf && anyOf.length > 0 && (!required || required.length === 0)) {
      if (!principal) throw new ApiException(ErrorCode.UNAUTHENTICATED);
      if (anyOf.some((key) => principal.permissions.has(key))) return true;
      await this.auditDenied(req, anyOf);
      throw new ApiException(ErrorCode.FORBIDDEN);
    }
    if (!required || required.length === 0) {
      this.logger.error(`Route ${route} has no access policy decorator; refused`);
      throw new ApiException(ErrorCode.FORBIDDEN);
    }
    if (!principal) throw new ApiException(ErrorCode.UNAUTHENTICATED);
    const missing = required.filter((key) => !principal.permissions.has(key));
    if (missing.length > 0) {
      await this.auditDenied(req, missing);
      throw new ApiException(ErrorCode.FORBIDDEN);
    }
    return true;
  }

  private async auditDenied(req: Request & RequestWithPrincipal, missing: readonly string[]): Promise<void> {
    await this.audit
      .record(requestContextOf(req), {
        action: "access.denied",
        targetType: "route",
        targetId: `${req.method} ${req.route?.path ?? req.path}`.slice(0, 64),
        permissionKey: missing[0]!.slice(0, 100),
        outcome: "DENIED",
        after: { missing: [...missing] },
      })
      .catch((error: unknown) => this.logger.warn({ err: error }, "could not audit a denied request"));
  }
}

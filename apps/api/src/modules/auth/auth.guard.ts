import { type CanActivate, type ExecutionContext, Inject, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";

import { ApiException } from "../../common/http/api-exception.js";
import { ErrorCode } from "../../common/http/error-codes.js";
import { AUTHENTICATOR, type Authenticator } from "./authenticator.js";
import type { RequestWithPrincipal } from "./principal.js";
import { IS_PUBLIC } from "./public.decorator.js";

/** Global guard 1 of 2: establishes who is calling. Public routes skip it. */
@Injectable()
export class AuthGuard implements CanActivate {
  private readonly reflector: Reflector;
  private readonly authenticator: Authenticator;

  constructor(reflector: Reflector, @Inject(AUTHENTICATOR) authenticator: Authenticator) {
    this.reflector = reflector;
    this.authenticator = authenticator;
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== "http") return false;
    const isPublic = this.reflector.getAllAndOverride<boolean | undefined>(IS_PUBLIC, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<Request & RequestWithPrincipal>();
    const principal = await this.authenticator.authenticate(req);
    if (!principal) throw new ApiException(ErrorCode.UNAUTHENTICATED);
    req.principal = principal;
    return true;
  }
}

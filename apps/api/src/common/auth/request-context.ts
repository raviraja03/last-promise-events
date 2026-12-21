import { createParamDecorator, type ExecutionContext } from "@nestjs/common";
import type { Request } from "express";

import { requestIdOf } from "../http/request-id.js";
import type { RequestWithPrincipal } from "./principal.js";

/** Who did something, from where: passed from controllers to services for audit and session records. */
export interface RequestContext {
  readonly requestId: string;
  /** Client IP as Express resolved it (TRUST_PROXY decides whether X-Forwarded-For is believed). */
  readonly ip: string | undefined;
  readonly userAgent: string | undefined;
  readonly actorId: string | undefined;
  readonly actorRoleKeys: readonly string[];
}

export function requestContextOf(req: Request & RequestWithPrincipal): RequestContext {
  const userAgent = req.headers["user-agent"];
  return {
    requestId: requestIdOf(req),
    ip: req.ip,
    userAgent: typeof userAgent === "string" ? userAgent.slice(0, 255) : undefined,
    actorId: req.principal?.id,
    actorRoleKeys: req.principal?.roleKeys ?? [],
  };
}

export const Ctx = createParamDecorator((_data: unknown, context: ExecutionContext): RequestContext =>
  requestContextOf(context.switchToHttp().getRequest()),
);

import { Controller, Get, Req } from "@nestjs/common";
import { ApiExcludeController } from "@nestjs/swagger";
import type { Request } from "express";

import { Public } from "../../common/auth/index.js";
import { ApiException } from "../../common/http/api-exception.js";
import { ErrorCode } from "../../common/http/error-codes.js";
import { EmailService, type OutboxEntry } from "./email.service.js";

const LOOPBACK = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);
const FORWARDING_HEADERS = ["x-forwarded-for", "forwarded", "x-real-ip"] as const;

/**
 * True only for a request made directly from this machine: the TCP peer is a loopback address (read
 * from the socket, never from a header) and no proxy forwarded it. A reverse proxy on the same host
 * also connects from loopback, so a request that carries a forwarding header is refused as well.
 */
export function isDirectLoopbackRequest(req: Pick<Request, "socket" | "headers">): boolean {
  const peer = req.socket.remoteAddress;
  if (!peer || !LOOPBACK.has(peer)) return false;
  return FORWARDING_HEADERS.every((name) => req.headers[name] === undefined);
}

/**
 * DEVELOPMENT ONLY: lists emails "sent" to the in-memory outbox (invitation and password-reset links,
 * booking and support links), so they can be opened locally. Registered only when NODE_ENV is not
 * production and EMAIL_TRANSPORT is dev-outbox (EmailModule.register); it does not exist in a
 * production build's routing table. It answers only direct requests from this machine (D29): a
 * development or staging server that is reachable from a network must not hand out sign-in links.
 * Any other caller gets the same 404 as a route that does not exist.
 */
@ApiExcludeController()
@Public()
@Controller({ path: "dev/outbox", version: "1" })
export class DevOutboxController {
  private readonly email: EmailService;

  constructor(email: EmailService) {
    this.email = email;
  }

  @Get()
  list(@Req() req: Request): readonly OutboxEntry[] {
    if (!isDirectLoopbackRequest(req)) throw new ApiException(ErrorCode.NOT_FOUND);
    return this.email.devOutbox();
  }
}

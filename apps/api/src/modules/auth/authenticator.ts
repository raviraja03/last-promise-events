import { Injectable } from "@nestjs/common";
import type { Request } from "express";

import type { Principal } from "./principal.js";

/** Injection token for the active Authenticator. */
export const AUTHENTICATOR = Symbol("AUTHENTICATOR");

/**
 * Resolves the caller from a request (ADR-006: `Authorization: Bearer <opaque session token>`, sent by
 * the mobile app directly and by the web BFFs server-to-server). Returns null when there is no valid
 * session; it must never throw for a bad token.
 */
export interface Authenticator {
  authenticate(req: Request): Promise<Principal | null>;
}

/**
 * Phase 3 foundation: there is no session store yet, so nobody is authenticated and every protected
 * route answers 401. This is deliberate: it is NOT a development mock and there is no bypass. The real
 * session authenticator replaces this provider when the identity work (execution-plan Phase 2) lands.
 */
@Injectable()
export class NoSessionAuthenticator implements Authenticator {
  async authenticate(): Promise<Principal | null> {
    return null;
  }
}

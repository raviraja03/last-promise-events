import { randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";

export const REQUEST_ID_HEADER = "x-request-id";

/** Accept an upstream ID (nginx, the BFFs) only if it is short and plain; otherwise mint a new one. */
const SAFE_REQUEST_ID = /^[A-Za-z0-9._:-]{8,128}$/;

/**
 * pino-http `genReqId`: the correlation ID for one request. It is logged on every line for the request,
 * echoed in the X-Request-Id response header and returned as `requestId` in every envelope.
 */
export function resolveRequestId(req: IncomingMessage, res: ServerResponse): string {
  const incoming = req.headers[REQUEST_ID_HEADER];
  const candidate = Array.isArray(incoming) ? incoming[0] : incoming;
  const id = candidate && SAFE_REQUEST_ID.test(candidate) ? candidate : randomUUID();
  res.setHeader("X-Request-Id", id);
  return id;
}

/** The request ID pino-http assigned, for code that only has the raw request. */
export function requestIdOf(req: unknown): string {
  const id = (req as { id?: unknown } | undefined)?.id;
  return typeof id === "string" && id ? id : "unknown";
}

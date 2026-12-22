import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, Logger } from "@nestjs/common";
import type { Request, Response } from "express";

import { ApiException } from "./api-exception.js";
import type { ApiErrorEnvelope } from "./envelope.js";
import { codeForStatus, ERROR_CODES, ErrorCode } from "./error-codes.js";
import { requestIdOf } from "./request-id.js";

interface MappedError {
  readonly status: number;
  readonly body: ApiErrorEnvelope["error"];
  readonly headers: Readonly<Record<string, string>>;
}

/** Errors raised by Express's body parser before Nest routing (malformed JSON, oversized body). */
interface BodyParserError {
  readonly type: string;
  readonly status?: number;
  readonly statusCode?: number;
}

function isBodyParserError(value: unknown): value is BodyParserError {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { type?: unknown }).type === "string" &&
    typeof ((value as { status?: unknown }).status ?? (value as { statusCode?: unknown }).statusCode) ===
      "number"
  );
}

/**
 * The database pool could not hand out a connection in time (pg-pool, possibly wrapped as a cause). The
 * API is overloaded, not broken: answer 503 with Retry-After so clients back off and retry (D29).
 */
const POOL_EXHAUSTED =
  /timeout exceeded when trying to connect|Connection terminated due to connection timeout|Unable to start a transaction in the given time/;

export function isPoolExhausted(value: unknown, depth = 0): boolean {
  if (depth > 3 || !(value instanceof Error)) return false;
  return POOL_EXHAUSTED.test(value.message) || isPoolExhausted(value.cause, depth + 1);
}

function standard(code: ErrorCode, headers: Record<string, string> = {}): MappedError {
  const spec = ERROR_CODES[code];
  return { status: spec.status, body: { code, message: spec.message, details: [] }, headers };
}

/** Maps anything thrown to the one error envelope. Never sends stacks, causes or internal messages. */
export function mapException(exception: unknown): MappedError {
  if (exception instanceof ApiException) {
    return {
      status: exception.getStatus(),
      body: {
        code: exception.code,
        message: exception.message,
        details: exception.details,
        ...(exception.fields ? { fields: exception.fields } : {}),
      },
      headers: exception.headers,
    };
  }
  if (exception instanceof HttpException) {
    return standard(codeForStatus(exception.getStatus()));
  }
  if (isBodyParserError(exception)) {
    const status = exception.status ?? exception.statusCode ?? 400;
    if (exception.type === "entity.too.large") return standard(ErrorCode.PAYLOAD_TOO_LARGE);
    if (exception.type === "entity.parse.failed") {
      const mapped = standard(ErrorCode.BAD_REQUEST);
      return { ...mapped, body: { ...mapped.body, message: "The request body is not valid JSON." } };
    }
    if (exception.type.endsWith("unsupported")) return standard(ErrorCode.UNSUPPORTED_MEDIA_TYPE);
    return standard(status >= 500 ? ErrorCode.INTERNAL_ERROR : codeForStatus(status));
  }
  if (isPoolExhausted(exception)) return standard(ErrorCode.SERVICE_UNAVAILABLE, { "Retry-After": "5" });
  return standard(ErrorCode.INTERNAL_ERROR);
}

/**
 * Global exception filter (ADR-004): the only place that writes error responses. 5xx are logged with
 * the error at `error`; 4xx are left to the access log.
 */
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger("ApiExceptionFilter");

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const req = http.getRequest<Request & { log?: { error: (obj: object, msg: string) => void } }>();
    const res = http.getResponse<Response>();
    const mapped = mapException(exception);

    if (!req.log) {
      // Rejected before the request logger ran (body parsing, content type): log it here instead.
      this.logger.warn(
        {
          reqId: requestIdOf(req),
          method: req.method,
          url: req.originalUrl,
          statusCode: mapped.status,
          code: mapped.body.code,
        },
        "request rejected before routing",
      );
    } else if (mapped.status >= 500) {
      req.log.error({ err: exception }, "request failed");
    }
    if (res.headersSent) {
      res.end();
      return;
    }
    for (const [name, value] of Object.entries(mapped.headers)) res.setHeader(name, value);
    const envelope: ApiErrorEnvelope = { success: false, error: mapped.body, requestId: requestIdOf(req) };
    res.status(mapped.status).json(envelope);
  }
}

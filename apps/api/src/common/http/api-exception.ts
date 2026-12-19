import { HttpException } from "@nestjs/common";

import type { ApiErrorDetail } from "./envelope.js";
import { ERROR_CODES, type ErrorCode } from "./error-codes.js";

export interface ApiExceptionOptions {
  /** Client-safe message. Defaults to the code's standard message. Ignored for 5xx codes. */
  readonly message?: string;
  readonly details?: readonly ApiErrorDetail[];
  readonly fields?: Readonly<Record<string, string>>;
  /** Extra response headers, e.g. Retry-After. */
  readonly headers?: Readonly<Record<string, string>>;
  /** Internal cause, logged but never sent to the client. */
  readonly cause?: unknown;
}

/**
 * The one exception domain code throws for an expected failure. Its `code` is stable and documented;
 * the status comes from the code table, so a code can never be sent with the wrong status.
 */
export class ApiException extends HttpException {
  readonly code: ErrorCode;
  readonly details: readonly ApiErrorDetail[];
  readonly fields: Readonly<Record<string, string>> | undefined;
  readonly headers: Readonly<Record<string, string>>;

  constructor(code: ErrorCode, options: ApiExceptionOptions = {}) {
    const spec = ERROR_CODES[code];
    const message = spec.status >= 500 || !options.message ? spec.message : options.message;
    super(message, spec.status, { cause: options.cause });
    this.code = code;
    this.details = options.details ?? [];
    this.fields = options.fields;
    this.headers = options.headers ?? {};
  }
}

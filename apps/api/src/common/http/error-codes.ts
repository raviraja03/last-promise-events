import { HttpStatus } from "@nestjs/common";

/**
 * Stable, machine-readable error codes (TRD §6 plus the codes the website's v1 routes and the mobile
 * contract already use). Clients branch on `code`, never on `message`. Add codes; never rename them.
 */
export const ErrorCode = {
  BAD_REQUEST: "BAD_REQUEST",
  VALIDATION_FAILED: "VALIDATION_FAILED",
  UNAUTHENTICATED: "UNAUTHENTICATED",
  SESSION_EXPIRED: "SESSION_EXPIRED",
  INVALID_CREDENTIALS: "INVALID_CREDENTIALS",
  INVALID_TOKEN: "INVALID_TOKEN",
  FORBIDDEN: "FORBIDDEN",
  NOT_FOUND: "NOT_FOUND",
  METHOD_NOT_ALLOWED: "METHOD_NOT_ALLOWED",
  CONFLICT: "CONFLICT",
  ALREADY_EXISTS: "ALREADY_EXISTS",
  INVALID_TRANSITION: "INVALID_TRANSITION",
  IDEMPOTENCY_KEY_REQUIRED: "IDEMPOTENCY_KEY_REQUIRED",
  SOLD_OUT: "SOLD_OUT",
  PAYMENT_REQUIRED: "PAYMENT_REQUIRED",
  PAYLOAD_TOO_LARGE: "PAYLOAD_TOO_LARGE",
  UNSUPPORTED_MEDIA_TYPE: "UNSUPPORTED_MEDIA_TYPE",
  UPGRADE_REQUIRED: "UPGRADE_REQUIRED",
  RATE_LIMITED: "RATE_LIMITED",
  SERVICE_UNAVAILABLE: "SERVICE_UNAVAILABLE",
  INTERNAL_ERROR: "INTERNAL_ERROR",
} as const;

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

interface ErrorCodeSpec {
  readonly status: number;
  /** Safe default message. Used whenever the thrower gives none, and always for 5xx. */
  readonly message: string;
}

export const ERROR_CODES: Readonly<Record<ErrorCode, ErrorCodeSpec>> = {
  BAD_REQUEST: { status: HttpStatus.BAD_REQUEST, message: "The request could not be understood." },
  VALIDATION_FAILED: {
    status: HttpStatus.UNPROCESSABLE_ENTITY,
    message: "Some fields are missing or invalid.",
  },
  UNAUTHENTICATED: { status: HttpStatus.UNAUTHORIZED, message: "Authentication is required." },
  SESSION_EXPIRED: { status: HttpStatus.UNAUTHORIZED, message: "Your session has expired." },
  INVALID_CREDENTIALS: { status: HttpStatus.UNAUTHORIZED, message: "The credentials are not valid." },
  INVALID_TOKEN: { status: HttpStatus.BAD_REQUEST, message: "This link or code is invalid or has expired." },
  FORBIDDEN: { status: HttpStatus.FORBIDDEN, message: "You do not have permission to do this." },
  NOT_FOUND: { status: HttpStatus.NOT_FOUND, message: "The requested resource was not found." },
  METHOD_NOT_ALLOWED: { status: HttpStatus.METHOD_NOT_ALLOWED, message: "This method is not allowed." },
  CONFLICT: { status: HttpStatus.CONFLICT, message: "The request conflicts with the current state." },
  ALREADY_EXISTS: { status: HttpStatus.CONFLICT, message: "The resource already exists." },
  INVALID_TRANSITION: {
    status: HttpStatus.CONFLICT,
    message: "The resource cannot move to the requested state.",
  },
  IDEMPOTENCY_KEY_REQUIRED: {
    status: HttpStatus.BAD_REQUEST,
    message: "An Idempotency-Key header is required for this request.",
  },
  SOLD_OUT: { status: HttpStatus.CONFLICT, message: "The requested inventory is no longer available." },
  PAYMENT_REQUIRED: { status: HttpStatus.PAYMENT_REQUIRED, message: "Payment is required." },
  PAYLOAD_TOO_LARGE: { status: HttpStatus.PAYLOAD_TOO_LARGE, message: "The request body is too large." },
  UNSUPPORTED_MEDIA_TYPE: {
    status: HttpStatus.UNSUPPORTED_MEDIA_TYPE,
    message: "The request content type is not supported.",
  },
  UPGRADE_REQUIRED: { status: 426, message: "Please update the app to continue." },
  RATE_LIMITED: { status: HttpStatus.TOO_MANY_REQUESTS, message: "Too many requests. Try again later." },
  SERVICE_UNAVAILABLE: {
    status: HttpStatus.SERVICE_UNAVAILABLE,
    message: "The service is temporarily unavailable.",
  },
  INTERNAL_ERROR: { status: HttpStatus.INTERNAL_SERVER_ERROR, message: "Something went wrong." },
};

/** Code used when a framework HttpException carries only a status. */
export function codeForStatus(status: number): ErrorCode {
  switch (status) {
    case 400:
      return ErrorCode.BAD_REQUEST;
    case 401:
      return ErrorCode.UNAUTHENTICATED;
    case 402:
      return ErrorCode.PAYMENT_REQUIRED;
    case 403:
      return ErrorCode.FORBIDDEN;
    case 404:
      return ErrorCode.NOT_FOUND;
    case 405:
      return ErrorCode.METHOD_NOT_ALLOWED;
    case 409:
      return ErrorCode.CONFLICT;
    case 413:
      return ErrorCode.PAYLOAD_TOO_LARGE;
    case 415:
      return ErrorCode.UNSUPPORTED_MEDIA_TYPE;
    case 422:
      return ErrorCode.VALIDATION_FAILED;
    case 426:
      return ErrorCode.UPGRADE_REQUIRED;
    case 429:
      return ErrorCode.RATE_LIMITED;
    case 503:
      return ErrorCode.SERVICE_UNAVAILABLE;
    default:
      return status >= 500 ? ErrorCode.INTERNAL_ERROR : ErrorCode.BAD_REQUEST;
  }
}

import { ApiException } from "./api-exception.js";
import { ErrorCode } from "./error-codes.js";

/** A 422 naming the offending fields, in the same shape the validation pipe produces. */
export function invalidFields(fields: Readonly<Record<string, string>>, message?: string): ApiException {
  return new ApiException(ErrorCode.VALIDATION_FAILED, {
    ...(message ? { message } : {}),
    fields,
    details: Object.entries(fields).map(([path, text]) => ({ path, message: text })),
  });
}

/** A 409 for a duplicate natural key (slug, name), naming the field. */
export function alreadyExists(field: string, message: string): ApiException {
  return new ApiException(ErrorCode.ALREADY_EXISTS, {
    message,
    fields: { [field]: message },
    details: [{ path: field, message, code: "ALREADY_EXISTS" }],
  });
}

/** A 409 for an optimistic-concurrency clash: someone else saved the record first. */
export function staleVersion(): ApiException {
  return new ApiException(ErrorCode.CONFLICT, {
    message: "Someone else changed this record after you opened it. Reload it and apply your changes again.",
    details: [{ path: "version", message: "stale version", code: "STALE_VERSION" }],
  });
}

/** A 409 for a lifecycle step that the record's current status does not allow. */
export function invalidTransition(from: string, action: string): ApiException {
  return new ApiException(ErrorCode.INVALID_TRANSITION, {
    message: `This cannot be done while the status is ${from}.`,
    details: [
      { path: "status", message: `${action} is not allowed from ${from}`, code: "INVALID_TRANSITION" },
    ],
  });
}

/** True for Prisma's unique-constraint violation (P2002), without importing the generated client here. */
export function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === "P2002";
}

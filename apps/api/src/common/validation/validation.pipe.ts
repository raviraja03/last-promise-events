import { StandardSchemaValidationPipe } from "@nestjs/common";
import type { StandardSchemaV1 } from "@standard-schema/spec";

import { ApiException } from "../http/api-exception.js";
import type { ApiErrorDetail } from "../http/envelope.js";
import { ErrorCode } from "../http/error-codes.js";

/** Dotted path for an issue: `items.0.name`; "" when the issue is about the whole value. */
export function issuePath(issue: StandardSchemaV1.Issue): string {
  return (issue.path ?? [])
    .map((segment) => (typeof segment === "object" && segment !== null ? segment.key : segment))
    .map(String)
    .join(".");
}

/** Converts Standard Schema issues (zod v4 and others) to the VALIDATION_FAILED exception. */
export function validationException(issues: readonly StandardSchemaV1.Issue[]): ApiException {
  const details: ApiErrorDetail[] = issues.map((issue) => ({
    path: issuePath(issue),
    message: issue.message,
  }));
  const fields: Record<string, string> = {};
  for (const detail of details) {
    if (!(detail.path in fields)) fields[detail.path] = detail.message;
  }
  return new ApiException(ErrorCode.VALIDATION_FAILED, { details, fields });
}

/**
 * Global validation pipe. Validates any `@Body/@Query/@Param({ schema })` argument against its zod
 * (Standard Schema) schema and replaces the value with the parsed output (coercion, defaults, stripping
 * of unknown keys). Arguments without a schema pass through untouched, so every input a handler reads
 * MUST declare a schema (docs/architecture/API_DEVELOPMENT_GUIDE.md §5).
 */
export function createValidationPipe(): StandardSchemaValidationPipe {
  return new StandardSchemaValidationPipe({ transform: true, exceptionFactory: validationException });
}

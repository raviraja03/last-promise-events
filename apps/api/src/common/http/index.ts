export { ApiException, type ApiExceptionOptions } from "./api-exception.js";
export { ApiExceptionFilter, mapException } from "./api-exception.filter.js";
export {
  alreadyExists,
  invalidFields,
  invalidTransition,
  isCheckViolation,
  isUniqueViolation,
  staleVersion,
} from "./domain-errors.js";
export {
  type ApiErrorDetail,
  type ApiErrorEnvelope,
  type ApiMeta,
  ApiResult,
  type ApiSuccessEnvelope,
  type CursorMeta,
  type PageMeta,
} from "./envelope.js";
export { codeForStatus, ERROR_CODES, ErrorCode } from "./error-codes.js";
export { REQUEST_ID_HEADER, requestIdOf, resolveRequestId } from "./request-id.js";
export { RawResponse, ResponseEnvelopeInterceptor } from "./response-envelope.interceptor.js";
export { cursorEnvelope, pagedEnvelope, successEnvelope } from "./openapi-schemas.js";

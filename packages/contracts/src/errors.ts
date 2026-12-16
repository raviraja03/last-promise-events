import { z } from 'zod';

/**
 * Error bodies returned by the API.
 * - v1 envelope (docs/mobile/API_CONTRACTS.md §1): `{ error: { code, message, fields? }, requestId? }`
 * - Current website routes: `{ error: string, fields? }`
 */
const fieldErrorsSchema = z.record(z.string(), z.array(z.string()));

export const apiErrorEnvelopeSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    fields: fieldErrorsSchema.optional(),
  }),
  requestId: z.string().optional(),
});

export const legacyApiErrorSchema = z.object({
  error: z.string(),
  fields: fieldErrorsSchema.optional(),
});

export type ApiFieldErrors = z.infer<typeof fieldErrorsSchema>;
export type ApiErrorEnvelope = z.infer<typeof apiErrorEnvelopeSchema>;

export type ParsedApiError = {
  message?: string;
  code?: string;
  fields?: ApiFieldErrors;
  requestId?: string;
};

/** Reads either error format; returns an empty object for anything else. */
export function parseApiErrorBody(body: unknown): ParsedApiError {
  const envelope = apiErrorEnvelopeSchema.safeParse(body);
  if (envelope.success) {
    const { error, requestId } = envelope.data;
    return { message: error.message, code: error.code, fields: error.fields, requestId };
  }
  const legacy = legacyApiErrorSchema.safeParse(body);
  if (legacy.success) return { message: legacy.data.error, fields: legacy.data.fields };
  return {};
}

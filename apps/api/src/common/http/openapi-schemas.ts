import { z } from "zod";

/**
 * OpenAPI helpers: describe a handler's `data` with zod and get the full success envelope documented.
 * `@ApiOkResponse({ standardSchema: successEnvelope(mySchema) })`
 */
export function successEnvelope<T extends z.ZodType>(data: T) {
  return z.object({
    success: z.literal(true),
    data,
    requestId: z.string(),
  });
}

export function pagedEnvelope<T extends z.ZodType>(item: T) {
  return z.object({
    success: z.literal(true),
    data: z.array(item),
    meta: z.object({
      page: z.number().int(),
      pageSize: z.number().int(),
      totalItems: z.number().int(),
      totalPages: z.number().int(),
    }),
    requestId: z.string(),
  });
}

export function cursorEnvelope<T extends z.ZodType>(item: T) {
  return z.object({
    success: z.literal(true),
    data: z.array(item),
    meta: z.object({ limit: z.number().int(), nextCursor: z.string().nullable() }),
    requestId: z.string(),
  });
}

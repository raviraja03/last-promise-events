import { z } from "zod";

import { ApiException } from "../http/api-exception.js";
import type { CursorMeta, PageMeta } from "../http/envelope.js";
import { ErrorCode } from "../http/error-codes.js";

/** Hard ceiling for any list endpoint (TRD §6). */
export const MAX_PAGE_SIZE = 100;
export const DEFAULT_PAGE_SIZE = 20;

/**
 * Page-based query (`?page=2&pageSize=50`): admin tables, where a total count and page jumps matter.
 */
export const pageQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
});
export type PageQuery = z.output<typeof pageQuerySchema>;

/**
 * Cursor-based query (`?cursor=…&limit=50`): high-volume or live feeds (TRD §6). The cursor is opaque
 * to clients: base64url JSON produced by encodeCursor.
 */
export const cursorQuerySchema = z.object({
  cursor: z.string().trim().max(512).optional(),
  limit: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
});
export type CursorQuery = z.output<typeof cursorQuerySchema>;

export function pageMeta(query: PageQuery, totalItems: number): PageMeta {
  return {
    page: query.page,
    pageSize: query.pageSize,
    totalItems,
    totalPages: Math.ceil(totalItems / query.pageSize),
  };
}

/** Prisma `skip/take` for a page query. */
export function pageWindow(query: PageQuery): { skip: number; take: number } {
  return { skip: (query.page - 1) * query.pageSize, take: query.pageSize };
}

export function encodeCursor(position: Readonly<Record<string, string | number>>): string {
  return Buffer.from(JSON.stringify(position), "utf8").toString("base64url");
}

/** Decodes and validates a cursor; a tampered or stale cursor is a 400, never a 500. */
export function decodeCursor<T>(cursor: string, schema: z.ZodType<T>): T {
  try {
    const decoded: unknown = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    const parsed = schema.safeParse(decoded);
    if (parsed.success) return parsed.data;
  } catch {
    // fall through
  }
  throw new ApiException(ErrorCode.BAD_REQUEST, {
    message: "The cursor is not valid.",
    details: [{ path: "cursor", message: "The cursor is not valid." }],
  });
}

export function cursorMeta(limit: number, nextCursor: string | null): CursorMeta {
  return { limit, nextCursor };
}

export interface SortField<F extends string> {
  readonly field: F;
  readonly direction: "asc" | "desc";
}

/**
 * `?sort=createdAt,-name`: comma-separated fields, `-` for descending. Only allow-listed fields are
 * accepted (an unknown field is a 422, never passed to the database). Up to 3 fields.
 */
export function sortSchema<const F extends string>(allowed: readonly [F, ...F[]], fallback: string) {
  const allowedSet = new Set<string>(allowed);
  return z
    .string()
    .trim()
    .max(200)
    .default(fallback)
    .transform((value, ctx): SortField<F>[] => {
      const parts = value
        .split(",")
        .map((part) => part.trim())
        .filter(Boolean);
      if (parts.length > 3) {
        ctx.addIssue({ code: "custom", message: "sort accepts at most 3 fields" });
        return z.NEVER;
      }
      const seen = new Set<string>();
      const result: SortField<F>[] = [];
      for (const part of parts) {
        const descending = part.startsWith("-");
        const field = descending ? part.slice(1) : part;
        if (!allowedSet.has(field) || seen.has(field)) {
          ctx.addIssue({ code: "custom", message: `sort field must be one of: ${allowed.join(", ")}` });
          return z.NEVER;
        }
        seen.add(field);
        result.push({ field: field as F, direction: descending ? "desc" : "asc" });
      }
      return result;
    });
}

/** Prisma `orderBy` from parsed sort fields. */
export function toOrderBy<F extends string>(sort: readonly SortField<F>[]): Array<Record<F, "asc" | "desc">> {
  return sort.map(({ field, direction }) => ({ [field]: direction }) as Record<F, "asc" | "desc">);
}

/** Free-text search parameter `?q=`: trimmed, bounded, optional. */
export const searchSchema = z.string().trim().min(1).max(100).optional();

/** Repeatable or comma-separated enum filter: `?status=OPEN,WON` or `?status=OPEN&status=WON`. */
export function enumListFilter<const V extends string>(values: readonly [V, ...V[]]) {
  return z
    .union([z.string(), z.array(z.string())])
    .transform((raw) => (Array.isArray(raw) ? raw : [raw]).flatMap((entry) => entry.split(",")))
    .transform((entries) => entries.map((entry) => entry.trim()).filter(Boolean))
    .pipe(z.array(z.enum(values)).max(values.length))
    .optional();
}

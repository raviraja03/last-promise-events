import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { getPrisma } from "@/lib/prisma";
import { readBoundedRequestBody } from "@/lib/enquiries/security";

/** An error the client is allowed to see. Anything else becomes a generic 500. */
export class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly fields?: Record<string, string[]>,
  ) {
    super(message);
  }
}

export const notFound = (what = "Not found.") => new HttpError(404, "NOT_FOUND", what);
export const conflict = (message: string, code = "CONFLICT") => new HttpError(409, code, message);
export const unavailable = (message = "This service is temporarily unavailable. Please try again later.") =>
  new HttpError(503, "SERVICE_UNAVAILABLE", message);

const NO_STORE = { "Cache-Control": "no-store" };

export function json(data: unknown, status = 200, headers: Record<string, string> = NO_STORE) {
  return new Response(JSON.stringify(data, (_key, value) => (typeof value === "bigint" ? Number(value) : value)), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

export const noContent = () => new Response(null, { status: 204, headers: NO_STORE });

export function db() {
  const prisma = getPrisma();
  if (!prisma) throw unavailable();
  return prisma;
}

function fieldErrors(error: z.ZodError) {
  const out: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_";
    (out[key] ??= []).push(issue.message);
  }
  return out;
}

export function validate<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new HttpError(422, "VALIDATION_FAILED", "Please review the highlighted fields.", fieldErrors(parsed.error));
  return parsed.data;
}

export async function readJson<S extends z.ZodType>(request: Request, schema: S, limit = 64_000): Promise<z.output<S>> {
  const body = await readBoundedRequestBody(request, limit);
  if (body.kind === "too-large") throw new HttpError(413, "PAYLOAD_TOO_LARGE", "The request is too large.");
  let raw: unknown = {};
  if (body.kind === "ok" && body.text.trim()) {
    try { raw = JSON.parse(body.text); } catch { throw new HttpError(400, "BAD_REQUEST", "The request body must be JSON."); }
  }
  return validate(schema, raw);
}

export function query<S extends z.ZodType>(request: Request, schema: S): z.output<S> {
  return validate(schema, Object.fromEntries(new URL(request.url).searchParams));
}

export const uuidParam = (value: string) => {
  if (!z.uuid().safeParse(value).success) throw notFound();
  return value;
};

/** Cursor pagination helpers: the cursor is the last item's id; callers fetch limit + 1 rows. */
export function page<T extends { id: string }>(rows: T[], limit: number) {
  const items = rows.slice(0, limit);
  return { items, nextCursor: rows.length > limit ? items[items.length - 1]?.id ?? null : null };
}
export function cursorArgs(cursor: string | undefined, limit: number): { cursor?: { id: string }; skip?: number; take: number } {
  return cursor && z.uuid().safeParse(cursor).success ? { cursor: { id: cursor }, skip: 1, take: limit + 1 } : { take: limit + 1 };
}

type Handler<C> = (request: Request, context: C) => Promise<Response>;

/** Wraps a route handler: request id, error envelope, no-store caching. */
export function route<C = unknown>(handler: Handler<C>): Handler<C> {
  return async (request, context) => {
    const requestId = `req_${randomUUID().replace(/-/g, "").slice(0, 16)}`;
    let response: Response;
    try {
      response = await handler(request, context);
    } catch (error) {
      if (error instanceof HttpError) {
        response = json({ error: { code: error.code, message: error.message, ...(error.fields ? { fields: error.fields } : {}) }, requestId }, error.status);
      } else {
        console.error(JSON.stringify({ event: "api_unhandled_error", requestId, path: new URL(request.url).pathname, name: error instanceof Error ? error.name : "unknown", message: error instanceof Error ? error.message.slice(0, 300) : undefined }));
        response = json({ error: { code: "INTERNAL_ERROR", message: "Something went wrong. Please try again." }, requestId }, 500);
      }
    }
    response.headers.set("X-Request-Id", requestId);
    return response;
  };
}

export const isoDate = (value: Date | null) => (value ? value.toISOString().slice(0, 10) : null);
export const toDate = (value: string | undefined | null) => (value ? new Date(`${value}T00:00:00.000Z`) : null);
export const money = (amountMinor: bigint | number, currency = "INR") => ({ amountMinor: Number(amountMinor), currency });

/**
 * Server-to-server calls to apps/api for staff authentication and administration. Free of Next.js imports,
 * so `src/proxy.ts` (token refresh) can use it as well as Server Actions and Server Components.
 * Tokens travel only between this server and the API; the browser holds them in HttpOnly cookies.
 */

export type ApiSuccess<T> = { ok: true; status: number; data: T; meta?: Record<string, unknown> };
export type ApiFailure = {
  ok: false;
  status: number;
  code: string;
  message: string;
  fields?: Record<string, string>;
  details?: { path?: string; message?: string; code?: string }[];
  requestId?: string;
};
export type ApiResult<T> = ApiSuccess<T> | ApiFailure;

export type ApiCallOptions = {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  /** A binary body (media upload) sent as-is with its content type, instead of JSON. */
  raw?: { bytes: Uint8Array; contentType: string };
  token?: string;
  /** The staff member's IP as admin-web's reverse proxy reported it (for throttling and audit). */
  clientIp?: string;
  userAgent?: string;
  timeoutMs?: number;
};

const UNAVAILABLE: ApiFailure = {
  ok: false,
  status: 0,
  code: "API_UNAVAILABLE",
  message: "The admin service could not be reached. Try again in a moment.",
};

export async function callStaffApi<T>(
  baseUrl: string | undefined,
  path: string,
  options: ApiCallOptions = {},
): Promise<ApiResult<T>> {
  if (!baseUrl)
    return {
      ...UNAVAILABLE,
      code: "API_NOT_CONFIGURED",
      message: "The admin API is not configured (ADMIN_API_BASE_URL).",
    };
  const headers: Record<string, string> = { Accept: "application/json" };
  if (options.raw) headers["Content-Type"] = options.raw.contentType;
  else if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  if (options.clientIp) headers["X-Forwarded-For"] = options.clientIp;
  if (options.userAgent) headers["User-Agent"] = options.userAgent.slice(0, 255);

  let response: Response;
  try {
    response = await fetch(`${baseUrl.replace(/\/+$/, "")}/api/v1${path}`, {
      method: options.method ?? (options.body === undefined && !options.raw ? "GET" : "POST"),
      headers,
      body: options.raw
        ? new Blob([options.raw.bytes as Uint8Array<ArrayBuffer>])
        : options.body === undefined
          ? undefined
          : JSON.stringify(options.body),
      cache: "no-store",
      signal: AbortSignal.timeout(options.timeoutMs ?? 10_000),
    });
  } catch {
    return UNAVAILABLE;
  }
  const payload = (await response.json().catch(() => undefined)) as Record<string, unknown> | undefined;
  if (response.ok && payload?.success === true) {
    return {
      ok: true,
      status: response.status,
      data: payload.data as T,
      meta: payload.meta as Record<string, unknown> | undefined,
    };
  }
  const error = (payload?.error ?? {}) as Record<string, unknown>;
  return {
    ok: false,
    status: response.status,
    code: typeof error.code === "string" ? error.code : "UNKNOWN",
    message: typeof error.message === "string" ? error.message : `Request failed (${response.status}).`,
    fields: error.fields as Record<string, string> | undefined,
    details: Array.isArray(error.details) ? (error.details as ApiFailure["details"]) : undefined,
    requestId: typeof payload?.requestId === "string" ? payload.requestId : undefined,
  };
}

/**
 * The client IP to forward. Prefers `X-Real-IP` (set by the nginx in front of admin-web, which overwrites
 * any client value); otherwise the last `X-Forwarded-For` hop, which nginx appended. A client-supplied
 * first hop is never trusted.
 */
export function clientIpFrom(headers: Headers): string | undefined {
  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  const hops = headers
    .get("x-forwarded-for")
    ?.split(",")
    .map((hop) => hop.trim())
    .filter(Boolean);
  return hops && hops.length > 0 ? hops[hops.length - 1] : undefined;
}

/** A readable label for a role key, e.g. `marketing_manager` → "Marketing Manager". */
export function roleLabelOf(roleKeys: readonly string[], isSuperAdmin: boolean): string {
  if (isSuperAdmin) return "Super Admin";
  if (roleKeys.length === 0) return "No role";
  const label = (key: string) =>
    key
      .split("_")
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" ");
  return roleKeys.length === 1 ? label(roleKeys[0]!) : `${label(roleKeys[0]!)} +${roleKeys.length - 1}`;
}

/** Field errors from an API failure, in the shape the forms use. */
export function fieldErrorsOf(failure: ApiFailure): Record<string, string[]> | undefined {
  if (!failure.fields) return undefined;
  return Object.fromEntries(Object.entries(failure.fields).map(([field, message]) => [field, [message]]));
}

/** A message for staff that never exposes internals. */
export function messageOf(failure: ApiFailure): string {
  switch (failure.code) {
    case "RATE_LIMITED":
      return "Too many attempts. Wait a few minutes and try again.";
    case "API_UNAVAILABLE":
    case "API_NOT_CONFIGURED":
    case "SERVICE_UNAVAILABLE":
    case "INTERNAL_ERROR":
      return `${failure.message}${failure.requestId ? ` (reference ${failure.requestId})` : ""}`;
    default: {
      const detail = failure.details?.find((entry) => entry.message && entry.code)?.message;
      return detail && failure.status === 403 ? `${failure.message} ${detail}.` : failure.message;
    }
  }
}

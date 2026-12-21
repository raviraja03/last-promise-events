import "server-only";

import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";

import { SESSION_COOKIE } from "../auth/cookies";
import {
  type ApiCallOptions,
  type ApiFailure,
  type ApiResult,
  callStaffApi,
  clientIpFrom,
} from "../auth/staff-api";
import { getServerEnv } from "../server-env";

/**
 * Calls apps/api as the signed-in staff member (bearer token from the HttpOnly cookie). For Server
 * Components and Server Actions only. apps/api is the authority for every permission and scope.
 */
export async function staffApi<T>(
  path: string,
  options: Omit<ApiCallOptions, "token" | "clientIp" | "userAgent"> = {},
): Promise<ApiResult<T>> {
  const env = getServerEnv();
  if (env.ADMIN_AUTH_MODE !== "api") {
    return {
      ok: false,
      status: 0,
      code: "PLACEHOLDER_MODE",
      message:
        "The development placeholder has no API session. Use ADMIN_AUTH_MODE=api with apps/api running.",
    };
  }
  const [cookieStore, requestHeaders] = await Promise.all([cookies(), headers()]);
  return callStaffApi<T>(env.ADMIN_API_BASE_URL, path, {
    ...options,
    token: cookieStore.get(SESSION_COOKIE.api)?.value,
    clientIp: clientIpFrom(requestHeaders),
    userAgent: requestHeaders.get("user-agent") ?? undefined,
  });
}

export type PageData<T> =
  | { kind: "ok"; data: T; meta?: Record<string, unknown> }
  | { kind: "denied" }
  | { kind: "error"; failure: ApiFailure };

/**
 * For pages: 401 → sign in again; 404 (missing, or outside the caller's scope) → not found;
 * 403 → the access-denied state; anything else → an error state with its reference.
 */
export async function loadPage<T>(path: string, currentPath: string): Promise<PageData<T>> {
  const result = await staffApi<T>(path);
  if (result.ok) return { kind: "ok", data: result.data, meta: result.meta };
  if (result.status === 401) redirect(`/login?next=${encodeURIComponent(currentPath)}`);
  if (result.status === 404) notFound();
  if (result.status === 403) return { kind: "denied" };
  return { kind: "error", failure: result };
}

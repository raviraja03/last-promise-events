import "server-only";

import { cookies } from "next/headers";
import { createApiClient, type ApiClient } from "@lp/api-client";

import { SESSION_COOKIE } from "../auth/cookies";
import { getServerEnv } from "../server-env";

export { ApiError, NetworkError } from "@lp/api-client";

export class ApiNotConfiguredError extends Error {
  constructor() {
    super("The admin API is not configured (ADMIN_API_BASE_URL is not set).");
    this.name = "ApiNotConfiguredError";
  }
}

/**
 * Server-to-server client for apps/api (ADR-002 §1: admin-web renders on the server and calls the API with
 * the staff session; the browser never calls the API directly, so no CORS is opened for the admin origin).
 *
 * Built on the shared `@lp/api-client` (base URL, bearer header, error normalisation for the TRD §6
 * envelope). Use it only from Server Components, Server Actions and route handlers, after `requireSession()`.
 *
 * The bearer token is the opaque API session token from the `api`-mode cookie. The development placeholder
 * has no API session, so no token is sent in that mode.
 */
export async function getAdminApiClient(): Promise<ApiClient> {
  const env = getServerEnv();
  const baseUrl = env.ADMIN_API_BASE_URL;
  if (!baseUrl) throw new ApiNotConfiguredError();
  const token = env.ADMIN_AUTH_MODE === "api" ? (await cookies()).get(SESSION_COOKIE.api)?.value : undefined;
  return createApiClient({ getBaseUrl: () => baseUrl, getAuthToken: () => token });
}

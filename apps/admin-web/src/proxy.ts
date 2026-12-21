import { NextResponse, type NextRequest } from "next/server";

import {
  clearedCookieWrites,
  REFRESH_COOKIE,
  SESSION_COOKIE,
  sessionCookieWrites,
  type SessionTokens,
} from "./lib/auth/cookies";
import { callStaffApi, clientIpFrom } from "./lib/auth/staff-api";

/**
 * Runs before every page request:
 * 1. A fresh nonce-based Content-Security-Policy (ADR-002: stricter than the customer site, which still
 *    allows 'unsafe-inline' scripts). Next.js applies the nonce to its own scripts automatically.
 * 2. Session refresh (`api` mode): when the 15-minute access cookie has gone but the refresh cookie is
 *    present, the refresh token is rotated with apps/api and the new access token is passed to this same
 *    request. A refused refresh (expired, revoked or reused) clears the cookies and goes to sign-in.
 * 3. An OPTIMISTIC auth redirect: no session cookie → /login. This is not the security check; the
 *    authoritative check is `requireSession()` in the data access layer (src/lib/auth/session.ts).
 */

const PUBLIC_PATHS = new Set([
  "/login",
  "/login/mfa",
  "/login/mfa/setup",
  "/forgot-password",
  "/reset-password",
  "/invite/accept",
]);

function contentSecurityPolicy(nonce: string, isDev: boolean): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    // Development needs inline styles for the dev overlay and hot reload. Production allows nonce'd styles only.
    `style-src 'self' ${isDev ? "'unsafe-inline'" : `'nonce-${nonce}'`}`,
    "img-src 'self' blob: data:",
    "font-src 'self'",
    `connect-src 'self'${isDev ? " ws: wss:" : ""}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(isDev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}

const isPlaceholderMode = () => process.env.ADMIN_AUTH_MODE === "development-placeholder";

function sessionCookieName(): string {
  return isPlaceholderMode() ? SESSION_COOKIE["development-placeholder"] : SESSION_COOKIE.api;
}

function loginRedirect(request: NextRequest, clearCookies: boolean): NextResponse {
  const { pathname, search } = request.nextUrl;
  const login = new URL("/login", request.url);
  if (pathname !== "/") login.searchParams.set("next", `${pathname}${search}`);
  const response = NextResponse.redirect(login);
  if (clearCookies)
    for (const write of clearedCookieWrites()) response.cookies.set(write.name, write.value, write.options);
  return response;
}

/** Rotates the refresh token. Returns the new tokens, or null when apps/api refuses (or is unreachable). */
async function refreshSession(request: NextRequest): Promise<SessionTokens | null | "unavailable"> {
  const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;
  if (!refreshToken) return null;
  const result = await callStaffApi<SessionTokens>(process.env.ADMIN_API_BASE_URL, "/admin/auth/refresh", {
    body: { refreshToken },
    clientIp: clientIpFrom(request.headers),
    userAgent: request.headers.get("user-agent") ?? undefined,
  });
  if (result.ok) return result.data;
  return result.status === 0 || result.status >= 500 ? "unavailable" : null;
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isPublic = PUBLIC_PATHS.has(pathname);

  let refreshed: SessionTokens | null = null;
  if (
    !isPlaceholderMode() &&
    !request.cookies.has(SESSION_COOKIE.api) &&
    request.cookies.has(REFRESH_COOKIE)
  ) {
    const outcome = await refreshSession(request);
    if (outcome === null) {
      if (!isPublic) return loginRedirect(request, true);
    } else if (outcome !== "unavailable") {
      refreshed = outcome;
      // The page rendered by this request sees the new access token.
      request.cookies.set(SESSION_COOKIE.api, outcome.accessToken);
    }
  }

  if (!isPublic && !request.cookies.has(sessionCookieName())) {
    return loginRedirect(request, false);
  }

  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = contentSecurityPolicy(nonce, process.env.NODE_ENV === "development");

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  if (refreshed) {
    for (const write of sessionCookieWrites(refreshed))
      response.cookies.set(write.name, write.value, write.options);
  }
  return response;
}

export const config = {
  matcher: [
    {
      // Everything except route handlers, build assets, metadata files and the app icon.
      source: "/((?!api/|_next/static|_next/image|favicon.ico|icon.svg|robots.txt).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};

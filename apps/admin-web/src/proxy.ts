import { NextResponse, type NextRequest } from "next/server";

import { SESSION_COOKIE } from "./lib/auth/cookies";

/**
 * Runs before every page request:
 * 1. A fresh nonce-based Content-Security-Policy (ADR-002: stricter than the customer site, which still
 *    allows 'unsafe-inline' scripts). Next.js applies the nonce to its own scripts automatically.
 * 2. An OPTIMISTIC auth redirect: no session cookie → /login. This is not the security check; the
 *    authoritative check is `requireSession()` in the data access layer (src/lib/auth/session.ts).
 */

const PUBLIC_PATHS = new Set(["/login"]);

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

function sessionCookieName(): string {
  return process.env.ADMIN_AUTH_MODE === "development-placeholder"
    ? SESSION_COOKIE["development-placeholder"]
    : SESSION_COOKIE.api;
}

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (!PUBLIC_PATHS.has(pathname) && !request.cookies.has(sessionCookieName())) {
    const login = new URL("/login", request.url);
    if (pathname !== "/") login.searchParams.set("next", `${pathname}${search}`);
    return NextResponse.redirect(login);
  }

  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = contentSecurityPolicy(nonce, process.env.NODE_ENV === "development");

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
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

import "server-only";

import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { getServerEnv } from "../server-env";
import { SESSION_COOKIE } from "./cookies";
import { createApiAuthProvider } from "./providers/api";
import { createDevPlaceholderProvider } from "./providers/dev-placeholder";
import type { AuthProvider, StaffSession } from "./types";

/**
 * Data Access Layer for authentication (Next.js authentication guide, "Creating a DAL").
 *
 * This is the authoritative check. `src/proxy.ts` only redirects early when no cookie is present
 * (optimistic). Every protected layout, page, Server Action and route handler calls `requireSession()`
 * or `getSession()` itself.
 */

export function getAuthProvider(): AuthProvider {
  const env = getServerEnv();
  if (env.ADMIN_AUTH_MODE === "development-placeholder") {
    // The environment schema guarantees a secret here and refuses this mode in production.
    return createDevPlaceholderProvider(env.ADMIN_DEV_SESSION_SECRET!);
  }
  return createApiAuthProvider();
}

/** The current session, verified once per request render. */
export const getSession = cache(async (): Promise<StaffSession | null> => {
  const provider = getAuthProvider();
  const cookieValue = (await cookies()).get(SESSION_COOKIE[provider.mode])?.value;
  return provider.getSession(cookieValue);
});

/** Redirects to sign-in when there is no valid session. */
export async function requireSession(nextPath?: string): Promise<StaffSession> {
  const session = await getSession();
  if (!session) {
    redirect(nextPath && nextPath !== "/" ? `/login?next=${encodeURIComponent(nextPath)}` : "/login");
  }
  return session;
}

/** UI gating only (ADR-002 §4): apps/api enforces every action independently. */
export function hasPermission(session: StaffSession, permission: string): boolean {
  return session.isSuperAdmin || session.permissions.includes(permission);
}

/** Redirects to sign-in, or returns the session and whether it holds the permission. */
export async function requirePermission(permission: string, nextPath?: string) {
  const session = await requireSession(nextPath);
  return { session, allowed: hasPermission(session, permission) };
}

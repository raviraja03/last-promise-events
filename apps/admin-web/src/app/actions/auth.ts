"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";

import { DEV_SESSION_TTL_SECONDS, SESSION_COOKIE } from "@/lib/auth/cookies";
import { API_SIGN_IN_UNAVAILABLE_MESSAGE } from "@/lib/auth/providers/api";
import { DEV_PLACEHOLDER_USER } from "@/lib/auth/providers/dev-placeholder";
import { safeRedirectPath } from "@/lib/auth/redirect";
import { signDevSession } from "@/lib/auth/session-token";
import { getServerEnv } from "@/lib/server-env";

export type SignInState = { message?: string; fieldErrors?: { email?: string[]; password?: string[] } };

const credentialsSchema = z.object({
  email: z.email("Enter a valid email address.").max(320),
  password: z.string().min(1, "Enter your password.").max(1024),
});

/**
 * Staff sign-in (`api` mode). Validates the form, then would call apps/api. The API does not exist yet, so
 * it reports "unavailable" without accepting anyone. Credentials are never logged or stored here.
 */
export async function signInWithCredentials(_state: SignInState, formData: FormData): Promise<SignInState> {
  const env = getServerEnv();
  if (env.ADMIN_AUTH_MODE !== "api") return { message: "Credential sign-in is disabled in this mode." };

  const parsed = credentialsSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors };

  // Phase 2 (API track): POST the credentials to apps/api, store the returned opaque token in
  // SESSION_COOKIE.api (HttpOnly, Secure, SameSite=Strict), then redirect to safeRedirectPath(next).
  return { message: API_SIGN_IN_UNAVAILABLE_MESSAGE };
}

/**
 * DEVELOPMENT PLACEHOLDER: starts a local session without checking any credentials. Re-checks the mode on
 * the server, so the action is inert unless the placeholder is enabled (which production refuses).
 */
export async function startDevelopmentSession(formData: FormData): Promise<void> {
  const env = getServerEnv();
  if (env.ADMIN_AUTH_MODE !== "development-placeholder" || env.NODE_ENV === "production") {
    redirect("/login");
  }
  const now = Math.floor(Date.now() / 1000);
  const token = await signDevSession(
    {
      v: 1,
      kind: "development-placeholder",
      sub: DEV_PLACEHOLDER_USER.id,
      iat: now,
      exp: now + DEV_SESSION_TTL_SECONDS,
    },
    env.ADMIN_DEV_SESSION_SECRET!,
  );
  (await cookies()).set(SESSION_COOKIE["development-placeholder"], token, {
    httpOnly: true,
    sameSite: "strict",
    secure: false,
    path: "/",
    maxAge: DEV_SESSION_TTL_SECONDS,
  });
  redirect(safeRedirectPath(formData.get("next")));
}

/** Clears both session cookies. In `api` mode it will also revoke the session in apps/api. */
export async function signOut(): Promise<void> {
  const store = await cookies();
  for (const name of Object.values(SESSION_COOKIE)) store.delete(name);
  redirect("/login");
}

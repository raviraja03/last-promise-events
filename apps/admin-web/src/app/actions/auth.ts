"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";

import {
  clearedCookieWrites,
  DEV_SESSION_TTL_SECONDS,
  SESSION_COOKIE,
  sessionCookieWrites,
  type SessionTokens,
} from "@/lib/auth/cookies";
import { DEV_PLACEHOLDER_USER } from "@/lib/auth/providers/dev-placeholder";
import { safeRedirectPath } from "@/lib/auth/redirect";
import { signDevSession } from "@/lib/auth/session-token";
import {
  type ApiCallOptions,
  callStaffApi,
  clientIpFrom,
  fieldErrorsOf,
  messageOf,
} from "@/lib/auth/staff-api";
import { field, type FormState } from "@/lib/forms";
import { getServerEnv } from "@/lib/server-env";

export type SignInState = FormState;

const credentialsSchema = z.object({
  email: z.email("Enter a valid email address.").max(320),
  password: z.string().min(1, "Enter your password.").max(256),
});
const newPasswordSchema = z
  .object({
    password: z.string().min(12, "Use at least 12 characters.").max(128, "Use at most 128 characters."),
    confirm: z.string(),
  })
  .refine((value) => value.password === value.confirm, {
    message: "The passwords do not match.",
    path: ["confirm"],
  });

/** Password-only sign-in (D31: no second factor). */
type LoginBody = { status: "AUTHENTICATED" } & SessionTokens;

async function apiMode(): Promise<boolean> {
  return getServerEnv().ADMIN_AUTH_MODE === "api";
}

/** Calls apps/api with the staff member's IP and browser, never with any cookie. */
async function authApi<T>(path: string, options: ApiCallOptions = {}) {
  const requestHeaders = await headers();
  return callStaffApi<T>(getServerEnv().ADMIN_API_BASE_URL, path, {
    ...options,
    clientIp: clientIpFrom(requestHeaders),
    userAgent: requestHeaders.get("user-agent") ?? undefined,
  });
}

/** Expires cookies with the attributes they were set with (see clearedCookieWrites). */
function clearCookies(store: Awaited<ReturnType<typeof cookies>>, names?: readonly string[]): void {
  for (const write of clearedCookieWrites(names)) store.set(write.name, write.value, write.options);
}

async function storeSession(tokens: SessionTokens): Promise<void> {
  const store = await cookies();
  for (const write of sessionCookieWrites(tokens)) store.set(write.name, write.value, write.options);
}

async function clearSessionCookies(): Promise<void> {
  const store = await cookies();
  clearCookies(store);
}

/** E-mail and password; a correct pair starts the session (D31). */
export async function signInWithCredentials(_state: FormState, formData: FormData): Promise<FormState> {
  if (!(await apiMode())) return { message: "Credential sign-in is disabled in this mode.", tone: "warning" };
  // React resets the form after the action; echoing the email lets the field show it again.
  const email = formData.get("email");
  const values = { email: typeof email === "string" ? email.slice(0, 320) : "" };
  const parsed = credentialsSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values };
  const next = safeRedirectPath(formData.get("next"));

  const result = await authApi<LoginBody>("/admin/auth/login", { body: parsed.data });
  if (!result.ok) {
    if (result.code === "INVALID_CREDENTIALS") {
      return {
        message: "The email or password is not correct, or the account cannot sign in.",
        tone: "danger",
        values,
      };
    }
    return { message: messageOf(result), tone: "danger", values };
  }
  await storeSession(result.data);
  redirect(next);
}

/** Always answers the same way (anti-enumeration, ADR-006). */
export async function requestPasswordReset(_state: FormState, formData: FormData): Promise<FormState> {
  const email = z.email().max(320).safeParse(field(formData, "email"));
  if (!email.success) return { fieldErrors: { email: ["Enter a valid email address."] } };
  const result = await authApi("/admin/auth/password/forgot", { body: { email: email.data } });
  if (!result.ok && result.code === "RATE_LIMITED") return { message: messageOf(result), tone: "danger" };
  return {
    done: true,
    tone: "success",
    message: "If a staff account uses that address, a reset link is on its way. It expires in 30 minutes.",
  };
}

async function submitNewPassword(path: string, formData: FormData, success: string): Promise<FormState> {
  const parsed = newPasswordSchema.safeParse({
    password: formData.get("password"),
    confirm: formData.get("confirm"),
  });
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors };
  const token = field(formData, "token") ?? "";
  const result = await authApi(path, { body: { token, password: parsed.data.password } });
  if (!result.ok) {
    if (result.code === "INVALID_TOKEN")
      return { message: "This link is invalid or has expired. Ask for a new one.", tone: "danger" };
    return { message: messageOf(result), tone: "danger", fieldErrors: fieldErrorsOf(result) };
  }
  await clearSessionCookies();
  return { done: true, tone: "success", message: success, continueHref: "/login" };
}

export async function resetPassword(_state: FormState, formData: FormData): Promise<FormState> {
  return submitNewPassword(
    "/admin/auth/password/reset",
    formData,
    "Your password has been changed and every session was signed out. Sign in with the new password.",
  );
}

export async function acceptInvitation(_state: FormState, formData: FormData): Promise<FormState> {
  return submitNewPassword(
    "/admin/auth/invitations/accept",
    formData,
    "Your account is ready. Sign in with your e-mail and new password.",
  );
}

/** Signed-in password change. apps/api signs out every session, this one included (ADR-006 §7). */
export async function changePassword(_state: FormState, formData: FormData): Promise<FormState> {
  const current = formData.get("currentPassword");
  if (typeof current !== "string" || current.length === 0)
    return { fieldErrors: { currentPassword: ["Enter your current password."] } };
  const parsed = newPasswordSchema.safeParse({
    password: formData.get("password"),
    confirm: formData.get("confirm"),
  });
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors };
  const token = (await cookies()).get(SESSION_COOKIE.api)?.value;
  const result = await authApi("/admin/auth/password/change", {
    token,
    body: { currentPassword: current, newPassword: parsed.data.password },
  });
  if (!result.ok) {
    if (result.code === "INVALID_CREDENTIALS")
      return { fieldErrors: { currentPassword: ["The current password is not correct."] } };
    const fields = fieldErrorsOf(result);
    return {
      message: messageOf(result),
      tone: "danger",
      fieldErrors: fields?.newPassword ? { password: fields.newPassword } : fields,
    };
  }
  await clearSessionCookies();
  redirect("/login?changed=1");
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

/** Revokes the session in apps/api (`api` mode), then clears every session cookie. */
export async function signOut(): Promise<void> {
  if (await apiMode()) {
    const token = (await cookies()).get(SESSION_COOKIE.api)?.value;
    if (token) await authApi("/admin/auth/logout", { method: "POST", body: {}, token });
  }
  await clearSessionCookies();
  redirect("/login");
}

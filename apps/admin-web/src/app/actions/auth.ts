"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";

import {
  apiCookieOptions,
  clearedCookieWrites,
  decodeMfaChallenge,
  DEV_SESSION_TTL_SECONDS,
  encodeMfaChallenge,
  MFA_CHALLENGE_COOKIE,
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

type LoginBody =
  | ({ status: "AUTHENTICATED"; recoveryCodes?: string[] } & SessionTokens)
  | { status: "MFA_REQUIRED" | "MFA_ENROLMENT_REQUIRED"; challengeToken: string; challengeExpiresAt: string };

const MFA_CHALLENGE_SECONDS = 5 * 60;
const MFA_ENROLMENT_SECONDS = 15 * 60;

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
  clearCookies(store, [MFA_CHALLENGE_COOKIE]);
}

async function clearSessionCookies(): Promise<void> {
  const store = await cookies();
  clearCookies(store);
}

/** Step 1: e-mail and password. apps/api decides whether MFA verification or enrolment comes next. */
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
  const body = result.data;
  if (body.status === "AUTHENTICATED") {
    await storeSession(body);
    redirect(next);
  }
  const step = body.status === "MFA_REQUIRED" ? "verify" : "enrol";
  (await cookies()).set(
    MFA_CHALLENGE_COOKIE,
    encodeMfaChallenge({ step, token: body.challengeToken }),
    apiCookieOptions(step === "verify" ? MFA_CHALLENGE_SECONDS : MFA_ENROLMENT_SECONDS),
  );
  const query = next === "/" ? "" : `?next=${encodeURIComponent(next)}`;
  redirect(step === "verify" ? `/login/mfa${query}` : `/login/mfa/setup${query}`);
}

async function readChallenge(step: "verify" | "enrol") {
  const challenge = decodeMfaChallenge((await cookies()).get(MFA_CHALLENGE_COOKIE)?.value);
  return challenge?.step === step ? challenge : null;
}

const EXPIRED_CHALLENGE: FormState = {
  message: "This sign-in attempt has expired. Sign in again.",
  tone: "warning",
  continueHref: "/login",
};

/** Step 2: a 6-digit authenticator code, or one recovery code. */
export async function verifyMfa(_state: FormState, formData: FormData): Promise<FormState> {
  const challenge = await readChallenge("verify");
  if (!challenge) return EXPIRED_CHALLENGE;
  const entered = (field(formData, "code") ?? "").replace(/\s+/g, "");
  if (!entered)
    return { fieldErrors: { code: ["Enter the code from your authenticator app, or a recovery code."] } };
  const proof = /^\d{6}$/.test(entered) ? { code: entered } : { recoveryCode: entered };
  const result = await authApi<LoginBody>("/admin/auth/mfa/verify", {
    body: { challengeToken: challenge.token, ...proof },
  });
  if (!result.ok) {
    if (result.code === "INVALID_TOKEN") {
      clearCookies(await cookies(), [MFA_CHALLENGE_COOKIE]);
      return EXPIRED_CHALLENGE;
    }
    if (result.code === "INVALID_CREDENTIALS")
      return { fieldErrors: { code: ["That code is not valid. Try the next code."] } };
    return { message: messageOf(result), tone: "danger" };
  }
  if (result.data.status !== "AUTHENTICATED") return EXPIRED_CHALLENGE;
  await storeSession(result.data);
  redirect(safeRedirectPath(formData.get("next")));
}

export type EnrolmentStart = { secret: string; otpauthUri: string } | { error: string } | null;

/**
 * Mandatory first-time MFA set-up: a new authenticator secret for this sign-in. Read during render (it
 * changes no cookie); calling it again replaces the unconfirmed secret.
 */
export async function startMfaEnrolment(): Promise<EnrolmentStart> {
  const challenge = await readChallenge("enrol");
  if (!challenge) return null;
  const result = await authApi<{ secret: string; otpauthUri: string }>("/admin/auth/mfa/enrol/start", {
    body: { challengeToken: challenge.token },
  });
  if (!result.ok) return result.code === "INVALID_TOKEN" ? null : { error: messageOf(result) };
  return result.data;
}

/** Confirms the authenticator, starts the session and shows the recovery codes once. */
export async function confirmMfaEnrolment(_state: FormState, formData: FormData): Promise<FormState> {
  const challenge = await readChallenge("enrol");
  if (!challenge) return EXPIRED_CHALLENGE;
  const code = (field(formData, "code") ?? "").replace(/\s+/g, "");
  if (!/^\d{6}$/.test(code))
    return { fieldErrors: { code: ["Enter the 6-digit code from your authenticator app."] } };
  const result = await authApi<LoginBody>("/admin/auth/mfa/enrol/confirm", {
    body: { challengeToken: challenge.token, code },
  });
  if (!result.ok) {
    if (result.code === "INVALID_TOKEN") return EXPIRED_CHALLENGE;
    if (result.code === "INVALID_CREDENTIALS")
      return {
        fieldErrors: {
          code: ["That code is not valid. Check the time on your phone and try the next code."],
        },
      };
    return { message: messageOf(result), tone: "danger" };
  }
  if (result.data.status !== "AUTHENTICATED") return EXPIRED_CHALLENGE;
  await storeSession(result.data);
  return {
    done: true,
    recoveryCodes: result.data.recoveryCodes ?? [],
    continueHref: safeRedirectPath(formData.get("next")),
  };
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
    "Your account is ready. Sign in to set up your authenticator app.",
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

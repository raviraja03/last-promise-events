import "server-only";
import { randomBytes } from "node:crypto";
import type { AppName } from "@lp/contracts";
import { db, HttpError } from "@/server/http";
import { hmac, secret } from "@/server/secrets";

const IDLE_DAYS = 30;
const ABSOLUTE_DAYS = 180;
const TOUCH_INTERVAL_MS = 60 * 60 * 1000;
const day = 24 * 60 * 60 * 1000;

const digest = (token: string) => hmac(secret("USER_SESSION_SECRET"), `session:${token}`);

export async function createSession(userId: string, app: AppName, details: { deviceName?: string; platform?: string }) {
  const token = randomBytes(32).toString("base64url");
  const now = Date.now();
  const expiresAt = new Date(now + IDLE_DAYS * day);
  await db().userSession.create({
    data: { userId, tokenHash: digest(token), app, deviceName: details.deviceName, platform: details.platform, expiresAt, absoluteExpiresAt: new Date(now + ABSOLUTE_DAYS * day) },
  });
  return { token, expiresAt };
}

export type AuthContext = {
  sessionId: string;
  app: AppName;
  user: { id: string; email: string; emailVerified: boolean; platformRole: string };
};

/** Resolves `Authorization: Bearer <token>`; null when absent, invalid, expired or revoked. */
export async function authenticate(request: Request): Promise<AuthContext | null> {
  const header = request.headers.get("authorization");
  const token = header?.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token || token.length > 200) return null;
  const now = new Date();
  const session = await db().userSession.findUnique({
    where: { tokenHash: digest(token) },
    include: { user: { select: { id: true, email: true, emailVerifiedAt: true, platformRole: true, status: true } } },
  });
  if (!session || session.revokedAt || session.expiresAt <= now || session.absoluteExpiresAt <= now || session.user.status !== "ACTIVE") return null;
  if (now.getTime() - session.lastUsedAt.getTime() > TOUCH_INTERVAL_MS) {
    const expiresAt = new Date(Math.min(now.getTime() + IDLE_DAYS * day, session.absoluteExpiresAt.getTime()));
    await db().userSession.update({ where: { id: session.id }, data: { lastUsedAt: now, expiresAt } });
  }
  return {
    sessionId: session.id,
    app: session.app as AppName,
    user: { id: session.user.id, email: session.user.email, emailVerified: Boolean(session.user.emailVerifiedAt), platformRole: session.user.platformRole },
  };
}

export async function requireUser(request: Request, options: { verified?: boolean } = {}) {
  const auth = await authenticate(request);
  if (!auth) throw new HttpError(401, "UNAUTHENTICATED", "Please sign in to continue.");
  if (options.verified && !auth.user.emailVerified) throw new HttpError(403, "EMAIL_NOT_VERIFIED", "Please verify your email address first.");
  return auth;
}

export async function revokeSessions(userId: string, options: { except?: string } = {}) {
  await db().userSession.updateMany({
    where: { userId, revokedAt: null, ...(options.except ? { id: { not: options.except } } : {}) },
    data: { revokedAt: new Date() },
  });
}

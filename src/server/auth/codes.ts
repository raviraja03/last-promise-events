import "server-only";
import { randomInt } from "node:crypto";
import { db, HttpError } from "@/server/http";
import { hmac, secret } from "@/server/secrets";

export type CodePurpose = "EMAIL_VERIFY" | "PASSWORD_RESET";
const TTL_MINUTES = 15;
const MAX_ATTEMPTS = 5;

const digest = (userId: string, purpose: CodePurpose, code: string) => hmac(secret("USER_SESSION_SECRET"), `${purpose}:${userId}:${code}`);

/** Issues a fresh 6-digit code and invalidates older unused codes for the same purpose. */
export async function issueCode(userId: string, purpose: CodePurpose) {
  const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
  const prisma = db();
  await prisma.$transaction([
    prisma.authToken.updateMany({ where: { userId, purpose, consumedAt: null }, data: { consumedAt: new Date() } }),
    prisma.authToken.create({ data: { userId, purpose, codeHash: digest(userId, purpose, code), expiresAt: new Date(Date.now() + TTL_MINUTES * 60_000) } }),
  ]);
  return { code, ttlMinutes: TTL_MINUTES };
}

const invalid = () => new HttpError(400, "INVALID_CODE", "That code is incorrect or has expired. Request a new one.");

/** Consumes the code if it matches; counts failed attempts and locks the code after five. */
export async function consumeCode(userId: string | null, purpose: CodePurpose, code: string) {
  if (!userId) throw invalid();
  const prisma = db();
  const token = await prisma.authToken.findFirst({ where: { userId, purpose, consumedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: "desc" } });
  if (!token || token.attempts >= MAX_ATTEMPTS) throw invalid();
  if (token.codeHash !== digest(userId, purpose, code)) {
    await prisma.authToken.update({ where: { id: token.id }, data: { attempts: { increment: 1 } } });
    throw invalid();
  }
  const claimed = await prisma.authToken.updateMany({ where: { id: token.id, consumedAt: null }, data: { consumedAt: new Date() } });
  if (claimed.count !== 1) throw invalid();
}

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Opaque bearer secrets (ADR-006 §3): 256 random bits, base64url, with a type prefix so a leaked token
 * is recognisable (secret scanners, logs) and can never be confused with another kind.
 */
export const TOKEN_PREFIX = {
  staffAccess: "lpsa_",
  staffRefresh: "lpsr_",
  mfaChallenge: "lpsc_",
  invitation: "lpsi_",
  passwordReset: "lpsp_",
} as const;

export type TokenKind = keyof typeof TOKEN_PREFIX;

export function generateToken(kind: TokenKind): string {
  return `${TOKEN_PREFIX[kind]}${randomBytes(32).toString("base64url")}`;
}

/** True when the value has the kind's prefix and a plausible body (cheap pre-check before a DB lookup). */
export function looksLikeToken(kind: TokenKind, value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.startsWith(TOKEN_PREFIX[kind]) &&
    /^[a-z]+_[A-Za-z0-9_-]{43}$/.test(value)
  );
}

/** Derives an independent sub-key from a master secret for one purpose (HMAC-based KDF). */
export function deriveKey(secret: string, purpose: string): Buffer {
  return createHmac("sha256", secret).update(`lp/${purpose}/v1`).digest();
}

/** Keyed hash for storing tokens and codes: a database leak alone does not reveal usable values. */
export function keyedHash(key: Buffer, value: string): string {
  return createHmac("sha256", key).update(value, "utf8").digest("hex");
}

export function constantTimeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a, "utf8");
  const right = Buffer.from(b, "utf8");
  return left.length === right.length && timingSafeEqual(left, right);
}

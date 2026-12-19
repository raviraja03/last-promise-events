/**
 * Signed session token for the DEVELOPMENT PLACEHOLDER only: `base64url(json).base64url(hmac-sha256)`.
 *
 * Real staff sessions (ADR-006) are issued and verified by apps/api; admin-web will hold the opaque API
 * session token in a `__Host-` cookie and never mint sessions itself. This module exists so that even the
 * development placeholder cannot be forged by editing a cookie.
 *
 * Pure Web Crypto (no Next.js imports): used by the session layer and unit tests.
 */

export type DevSessionPayload = {
  v: 1;
  kind: "development-placeholder";
  sub: string;
  /** Issued-at and expiry, seconds since the epoch. */
  iat: number;
  exp: number;
};

const encoder = new TextEncoder();

function toBase64Url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64url");
}

function fromBase64Url(value: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return null;
  return new Uint8Array(Buffer.from(value, "base64url"));
}

async function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
    "verify",
  ]);
}

export async function signDevSession(payload: DevSessionPayload, secret: string): Promise<string> {
  const body = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const signature = await crypto.subtle.sign("HMAC", await hmacKey(secret), encoder.encode(body));
  return `${body}.${toBase64Url(new Uint8Array(signature))}`;
}

/** Returns the payload when the signature is valid and the token has not expired; otherwise null. */
export async function verifyDevSession(
  token: string | undefined,
  secret: string,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): Promise<DevSessionPayload | null> {
  if (!token || token.length > 2048) return null;
  const [body, signature, extra] = token.split(".");
  if (!body || !signature || extra !== undefined) return null;
  const signatureBytes = fromBase64Url(signature);
  const bodyBytes = fromBase64Url(body);
  if (!signatureBytes || !bodyBytes) return null;

  // crypto.subtle.verify compares in constant time.
  const valid = await crypto.subtle.verify(
    "HMAC",
    await hmacKey(secret),
    signatureBytes,
    encoder.encode(body),
  );
  if (!valid) return null;

  let payload: unknown;
  try {
    payload = JSON.parse(new TextDecoder().decode(bodyBytes));
  } catch {
    return null;
  }
  if (!isDevSessionPayload(payload)) return null;
  if (payload.exp <= nowSeconds || payload.iat > nowSeconds + 60) return null;
  return payload;
}

function isDevSessionPayload(value: unknown): value is DevSessionPayload {
  if (typeof value !== "object" || value === null) return false;
  const p = value as Record<string, unknown>;
  return (
    p.v === 1 &&
    p.kind === "development-placeholder" &&
    typeof p.sub === "string" &&
    Number.isInteger(p.iat) &&
    Number.isInteger(p.exp)
  );
}

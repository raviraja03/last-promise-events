import "server-only";
import { z } from "zod";
import { HttpError } from "@/server/http";
import { hmac, secret } from "@/server/secrets";

/** Requires an `Idempotency-Key: <uuid>` header and returns its keyed hash, scoped to the user and operation. */
export function idempotencyHash(request: Request, scope: string, userId: string) {
  const key = request.headers.get("idempotency-key") ?? "";
  if (!z.uuid().safeParse(key).success) throw new HttpError(400, "IDEMPOTENCY_KEY_REQUIRED", "Send an Idempotency-Key header (UUID) with this request.");
  return hmac(secret("USER_SESSION_SECRET"), `${scope}:${userId}:${key}`);
}

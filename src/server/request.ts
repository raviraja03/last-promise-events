import "server-only";
import { consumeRateLimit } from "@/lib/enquiries/rate-limit";
import { HttpError } from "@/server/http";
import { hmac, secret } from "@/server/secrets";

/**
 * Client IP from the header the reverse proxy sets (TRUSTED_IP_HEADER, default x-real-ip; nginx:
 * `proxy_set_header X-Real-IP $remote_addr;`). Client-supplied X-Forwarded-For is not trusted.
 */
export function clientIpHash(request: Request) {
  const header = (process.env.TRUSTED_IP_HEADER || "x-real-ip").toLowerCase();
  const ip = request.headers.get(header)?.split(",")[0]?.trim() || "unknown";
  return hmac(secret("RATE_LIMIT_HASH_SECRET"), ip);
}

export async function rateLimit(key: string, limit: number, windowSeconds: number) {
  const allowed = await consumeRateLimit(`v1:${key}`, limit, windowSeconds);
  if (!allowed) throw new HttpError(429, "RATE_LIMITED", "Too many attempts. Please wait a while and try again.");
}

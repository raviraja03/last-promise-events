import "server-only";
import { createHmac } from "node:crypto";
import { unavailable } from "@/server/http";

export function secret(name: "USER_SESSION_SECRET" | "IDEMPOTENCY_SECRET" | "RATE_LIMIT_HASH_SECRET") {
  const value = process.env[name];
  if (!value || value.length < 32) {
    console.error(JSON.stringify({ event: "missing_secret", name }));
    throw unavailable();
  }
  return value;
}

export const hmac = (key: string, value: string) => createHmac("sha256", key).update(value).digest("hex");

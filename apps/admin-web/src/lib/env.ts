import { z } from "zod";

/**
 * Environment schema for admin-web. Pure (no Next.js or server-only imports) so it is unit-tested.
 * Server code reads it through `getServerEnv()` in `server-env.ts`.
 *
 * Error messages name the variable and the rule, never the value: secrets must not reach logs.
 */

export const AUTH_MODES = ["api", "development-placeholder"] as const;
export type AuthMode = (typeof AUTH_MODES)[number];

/** Treat empty strings (e.g. `ADMIN_API_BASE_URL=` in a .env file) as unset. */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === "" ? undefined : value), schema.optional());

function isSecureOrLocalUrl(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.protocol === "https:") return true;
    return url.protocol === "http:" && (url.hostname === "localhost" || url.hostname === "127.0.0.1");
  } catch {
    return false;
  }
}

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
    ADMIN_AUTH_MODE: optional(z.enum(AUTH_MODES)).default("api"),
    ADMIN_API_BASE_URL: optional(
      z.string().refine(isSecureOrLocalUrl, "must be an https URL (http is allowed for localhost only)"),
    ),
    ADMIN_DEV_SESSION_SECRET: optional(z.string().min(32, "must be at least 32 characters")),
  })
  .superRefine((env, ctx) => {
    if (env.ADMIN_AUTH_MODE !== "development-placeholder") return;
    if (env.NODE_ENV === "production") {
      ctx.addIssue({
        code: "custom",
        path: ["ADMIN_AUTH_MODE"],
        message:
          "development-placeholder is refused when NODE_ENV=production. It is not authentication; use 'api'.",
      });
    }
    if (!env.ADMIN_DEV_SESSION_SECRET) {
      ctx.addIssue({
        code: "custom",
        path: ["ADMIN_DEV_SESSION_SECRET"],
        message: "is required when ADMIN_AUTH_MODE=development-placeholder",
      });
    }
  });

export type AdminEnv = z.infer<typeof envSchema>;

export class InvalidEnvironmentError extends Error {
  readonly issues: string[];

  constructor(issues: string[]) {
    super(`Invalid admin-web environment:\n- ${issues.join("\n- ")}`);
    this.name = "InvalidEnvironmentError";
    this.issues = issues;
  }
}

export function parseAdminEnv(raw: Record<string, string | undefined>): AdminEnv {
  const result = envSchema.safeParse({
    NODE_ENV: raw.NODE_ENV,
    ADMIN_AUTH_MODE: raw.ADMIN_AUTH_MODE,
    ADMIN_API_BASE_URL: raw.ADMIN_API_BASE_URL,
    ADMIN_DEV_SESSION_SECRET: raw.ADMIN_DEV_SESSION_SECRET,
  });
  if (!result.success) {
    throw new InvalidEnvironmentError(
      result.error.issues.map((issue) => `${issue.path.join(".") || "environment"}: ${issue.message}`),
    );
  }
  return result.data;
}

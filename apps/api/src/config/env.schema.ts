import { z } from "zod";

/**
 * Environment contract for apps/api. Validated once at startup; the process refuses to start on any
 * error. Error messages name the variable and the rule, never the value (values can be secrets).
 */

const booleanString = z
  .enum(["true", "false"], { error: 'must be "true" or "false"' })
  .transform((value) => value === "true");

const positiveInt = (min: number, max: number) => z.coerce.number().int().min(min).max(max);

/** `false` (default), `loopback`, or a hop count 1-5. `true` is refused: it trusts any X-Forwarded-For. */
const trustProxy = z
  .string()
  .trim()
  .regex(/^(false|loopback|[1-5])$/, 'must be "false", "loopback" or a hop count from 1 to 5')
  .transform((value): false | "loopback" | number =>
    value === "false" ? false : value === "loopback" ? "loopback" : Number(value),
  );

const originList = z
  .string()
  .trim()
  .transform((value, ctx) => {
    const origins = value
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean);
    for (const origin of origins) {
      let parsed: URL;
      try {
        parsed = new URL(origin);
      } catch {
        ctx.addIssue({ code: "custom", message: "each entry must be an absolute origin URL" });
        return z.NEVER;
      }
      if (parsed.origin !== origin || !["http:", "https:"].includes(parsed.protocol)) {
        ctx.addIssue({
          code: "custom",
          message: "each entry must be a bare http(s) origin with no path, e.g. https://admin.example.com",
        });
        return z.NEVER;
      }
    }
    return origins;
  });

export const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    HOST: z.string().trim().min(1).default("127.0.0.1"),
    PORT: positiveInt(1, 65535).default(4000),
    LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),

    DATABASE_URL: z
      .string()
      .trim()
      .regex(/^postgres(ql)?:\/\//, "must be a postgres:// or postgresql:// connection URL")
      .optional(),
    DATABASE_READY_TIMEOUT_MS: positiveInt(100, 30_000).default(2_000),

    CORS_ALLOWED_ORIGINS: originList.default([]),
    TRUST_PROXY: trustProxy.default(false),
    RATE_LIMIT_TTL_SECONDS: positiveInt(1, 86_400).default(60),
    RATE_LIMIT_MAX: positiveInt(1, 100_000).default(120),
    BODY_LIMIT: z
      .string()
      .trim()
      .regex(/^\d{1,4}(kb|mb)$/, 'must look like "100kb" or "1mb"')
      .default("100kb"),
    SWAGGER_ENABLED: booleanString.optional(),
    SHUTDOWN_TIMEOUT_MS: positiveInt(1_000, 120_000).default(10_000),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV !== "production") return;
    if (!env.DATABASE_URL) {
      ctx.addIssue({ code: "custom", path: ["DATABASE_URL"], message: "is required in production" });
    }
    if (env.CORS_ALLOWED_ORIGINS.some((origin) => !origin.startsWith("https://"))) {
      ctx.addIssue({
        code: "custom",
        path: ["CORS_ALLOWED_ORIGINS"],
        message: "must use https:// origins in production",
      });
    }
  });

export type Env = z.output<typeof envSchema>;

/** Resolved, typed configuration consumed by the application. */
export interface AppConfig {
  readonly nodeEnv: Env["NODE_ENV"];
  readonly isProduction: boolean;
  readonly host: string;
  readonly port: number;
  readonly logLevel: Env["LOG_LEVEL"];
  readonly database: { readonly url: string | undefined; readonly readyTimeoutMs: number };
  readonly http: {
    readonly corsAllowedOrigins: readonly string[];
    readonly trustProxy: false | "loopback" | number;
    readonly bodyLimit: string;
    readonly shutdownTimeoutMs: number;
  };
  readonly rateLimit: { readonly ttlSeconds: number; readonly max: number };
  readonly swagger: { readonly enabled: boolean };
}

export class ConfigValidationError extends Error {
  readonly problems: readonly string[];

  constructor(problems: readonly string[]) {
    super(`Invalid API environment configuration:\n  - ${problems.join("\n  - ")}`);
    this.name = "ConfigValidationError";
    this.problems = problems;
  }
}

/** Parses an environment record (normally `process.env`). Throws ConfigValidationError, naming keys only. */
export function loadConfig(source: Record<string, string | undefined>): AppConfig {
  // Treat empty strings as unset so `FOO=` in an env file falls back to the default.
  const cleaned = Object.fromEntries(
    Object.entries(source).filter(([, value]) => value !== undefined && value.trim() !== ""),
  );
  const result = envSchema.safeParse(cleaned);
  if (!result.success) {
    throw new ConfigValidationError(
      result.error.issues.map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`),
    );
  }
  const env = result.data;
  const isProduction = env.NODE_ENV === "production";
  return Object.freeze({
    nodeEnv: env.NODE_ENV,
    isProduction,
    host: env.HOST,
    port: env.PORT,
    logLevel: env.LOG_LEVEL,
    database: { url: env.DATABASE_URL, readyTimeoutMs: env.DATABASE_READY_TIMEOUT_MS },
    http: {
      corsAllowedOrigins: env.CORS_ALLOWED_ORIGINS,
      trustProxy: env.TRUST_PROXY,
      bodyLimit: env.BODY_LIMIT,
      shutdownTimeoutMs: env.SHUTDOWN_TIMEOUT_MS,
    },
    rateLimit: { ttlSeconds: env.RATE_LIMIT_TTL_SECONDS, max: env.RATE_LIMIT_MAX },
    swagger: { enabled: env.SWAGGER_ENABLED ?? !isProduction },
  });
}

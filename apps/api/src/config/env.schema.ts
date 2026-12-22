import { randomBytes } from "node:crypto";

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

/** Base64 that decodes to exactly 32 bytes (an AES-256 key). */
const aes256Key = z
  .string()
  .trim()
  .refine(
    (value) => Buffer.from(value, "base64").length === 32,
    "must be base64 for exactly 32 random bytes",
  );

const webOrigin = z
  .string()
  .trim()
  .refine((value) => {
    try {
      const url = new URL(value);
      return ["http:", "https:"].includes(url.protocol) && url.origin === value.replace(/\/$/, "");
    } catch {
      return false;
    }
  }, "must be a bare http(s) origin, e.g. https://admin.example.com")
  .transform((value) => value.replace(/\/$/, ""));

export const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    /**
     * Which deployment this is (D30). Only meaningful with NODE_ENV=production: "staging" keeps every
     * production hardening rule but allows the gateway's test mode (the fake gateway) until the real
     * gateway is approved. Unset = "production" under NODE_ENV=production.
     */
    APP_ENV: z.enum(["staging", "production"]).optional(),
    /**
     * What this process runs (D30): "api" serves HTTP only, "worker" runs the background jobs only
     * (notification delivery, hold expiry), "all" does both (development and single-process hosts).
     */
    APP_ROLE: z.enum(["all", "api", "worker"]).default("all"),
    /** The worker's own liveness/readiness listener. Loopback by default: it is for systemd and monitors. */
    WORKER_HEALTH_HOST: z.string().trim().min(1).default("127.0.0.1"),
    WORKER_HEALTH_PORT: positiveInt(1, 65535).default(4101),
    HOST: z.string().trim().min(1).default("127.0.0.1"),
    PORT: positiveInt(1, 65535).default(4000),
    LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),

    DATABASE_URL: z
      .string()
      .trim()
      .regex(/^postgres(ql)?:\/\//, "must be a postgres:// or postgresql:// connection URL")
      .optional(),
    DATABASE_READY_TIMEOUT_MS: positiveInt(100, 30_000).default(2_000),
    DATABASE_POOL_MAX: positiveInt(1, 100).default(10),
    /**
     * How long a request may wait to open or borrow a pool connection before it fails (D29). Separate
     * from the readiness probe timeout: a burst that queues for a connection should wait, not get a 500.
     */
    DATABASE_POOL_TIMEOUT_MS: positiveInt(500, 60_000).default(10_000),

    /** Keys token hashing (access, refresh, reset, invitation, MFA challenge) and IP hashing. */
    STAFF_AUTH_SECRET: z.string().min(32, "must be at least 32 characters").optional(),
    /** AES-256-GCM key for TOTP secrets. Separate from STAFF_AUTH_SECRET so either can rotate alone. */
    STAFF_MFA_ENCRYPTION_KEY: aes256Key.optional(),
    /** Where staff are sent by invitation and password-reset emails. */
    ADMIN_WEB_BASE_URL: webOrigin.default("http://localhost:3001"),
    /**
     * dev-outbox (in memory, development only) or smtp (any SMTP relay: Amazon SES SMTP in Mumbai, Zoho,
     * Google Workspace; D27). Production refuses dev-outbox.
     */
    EMAIL_TRANSPORT: z.enum(["dev-outbox", "smtp"]).default("dev-outbox"),
    SMTP_HOST: z.string().trim().min(1).max(253).optional(),
    SMTP_PORT: positiveInt(1, 65_535).default(587),
    /** true = TLS from the first byte (port 465); false = STARTTLS, which is then required. */
    SMTP_SECURE: booleanString.default(false),
    SMTP_USER: z.string().trim().min(1).max(320).optional(),
    SMTP_PASSWORD: z.string().min(1).max(500).optional(),
    /** The sender, e.g. "Last Promise Events <no-reply@lastpromiseevents.com>". */
    EMAIL_FROM: z
      .string()
      .trim()
      .min(3)
      .max(320)
      .regex(/^[^\r\n]+$/, "must be one line")
      .optional(),

    /**
     * Notifications (D27). With REDIS_URL, BullMQ carries delivery jobs; without it an in-process poller
     * reads due messages from the database. The database is the record either way.
     */
    REDIS_URL: z
      .string()
      .trim()
      .regex(/^rediss?:\/\//, "must be a redis:// or rediss:// URL")
      .optional(),
    /** How often the poller (or the BullMQ recovery sweep) looks for due messages; 0 = off (tests). */
    NOTIFICATION_POLL_INTERVAL_SECONDS: z.coerce.number().int().min(0).max(3_600).default(5),
    NOTIFICATION_MAX_ATTEMPTS: positiveInt(1, 10).default(5),
    /** First retry delay; doubles each attempt, capped at one hour. */
    NOTIFICATION_RETRY_BASE_SECONDS: positiveInt(1, 3_600).default(30),
    /** Sends per channel per minute from this process (provider protection). */
    NOTIFICATION_RATE_PER_MINUTE: positiveInt(1, 10_000).default(60),
    /** Messages to one recipient per hour; more are held back until the hour passes. */
    NOTIFICATION_RECIPIENT_HOURLY_LIMIT: positiveInt(1, 1_000).default(10),
    /** Where operational alerts go (payment reconciliation issues). Unset = no alert e-mails. */
    NOTIFICATION_OPS_EMAIL: z.email().max(320).optional(),
    /** SMS waits for DLT registration and push for the mobile app: fakes only (D27). */
    SMS_PROVIDER: z.enum(["fake"]).default("fake"),
    PUSH_PROVIDER: z.enum(["fake"]).default("fake"),
    /** local: a folder on disk (development and tests). s3: any S3-compatible bucket (D7: S3 Mumbai; D30). */
    MEDIA_STORAGE: z.enum(["local", "s3"]).default("local"),
    S3_BUCKET: z
      .string()
      .trim()
      .regex(/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/, "must be a valid S3 bucket name")
      .optional(),
    S3_REGION: z.string().trim().min(1).max(40).default("ap-south-1"),
    /** Only for S3-compatible services other than AWS (MinIO, R2). Unset = AWS. */
    S3_ENDPOINT: z.url({ protocol: /^https?$/ }).optional(),
    /** Path-style URLs (bucket in the path): needed by MinIO. AWS and R2 use virtual-hosted style. */
    S3_FORCE_PATH_STYLE: booleanString.default(false),
    /** Static keys. Leave both unset on AWS to use the instance role or the standard AWS credential chain. */
    S3_ACCESS_KEY_ID: z.string().trim().min(1).max(256).optional(),
    S3_SECRET_ACCESS_KEY: z.string().min(1).max(256).optional(),
    /** Prefix inside the bucket, so staging and production can never share keys. */
    S3_KEY_PREFIX: z
      .string()
      .trim()
      .regex(/^[a-z0-9-]{1,40}$/, "must be lower-case letters, digits and hyphens")
      .optional(),
    /** Folder for the local media driver (relative to the working directory). Never used in production. */
    MEDIA_LOCAL_DIR: z.string().trim().min(1).max(400).default(".media-local"),
    /** Largest accepted image upload, in bytes (default 5 MiB, at most 20 MiB). */
    MEDIA_MAX_BYTES: positiveInt(1_024, 20 * 1024 * 1024).default(5 * 1024 * 1024),

    /** Only the fake gateway exists until the payment gateway is approved (D6). Refused in production. */
    PAYMENT_PROVIDER: z.enum(["fake"]).default("fake"),
    /** Signs and verifies fake-gateway webhooks. Generated per process when unset (development and test). */
    PAYMENT_FAKE_WEBHOOK_SECRET: z.string().min(32, "must be at least 32 characters").optional(),
    /** How long unpaid seats stay held (D25: 10 minutes, founder 2026-12-21). */
    BOOKING_HOLD_MINUTES: positiveInt(1, 60).default(10),
    /** How often expired holds are swept, in seconds; 0 turns the sweep off (tests run it on demand). */
    BOOKING_SWEEP_INTERVAL_SECONDS: z.coerce.number().int().min(0).max(3_600).default(60),
    /**
     * Derives the QR token of every ticket (D26). Its own secret, so rotating staff secrets never voids
     * tickets; rotating this one voids every issued QR code. Required in production.
     */
    TICKET_QR_SECRET: z.string().min(32, "must be at least 32 characters").optional(),

    CORS_ALLOWED_ORIGINS: originList.default([]),
    TRUST_PROXY: trustProxy.default(false),
    RATE_LIMIT_TTL_SECONDS: positiveInt(1, 86_400).default(60),
    RATE_LIMIT_MAX: positiveInt(1, 100_000).default(120),
    /**
     * Report bulkhead (D29): report SQL statements allowed at once in this process, and how long a
     * statement waits for a slot before the request gets a 503. Capped below DATABASE_POOL_MAX so
     * bookings, check-in and the workers always keep connections.
     */
    REPORT_MAX_CONCURRENT_QUERIES: positiveInt(1, 50).default(3),
    REPORT_QUEUE_TIMEOUT_MS: positiveInt(1_000, 120_000).default(20_000),
    BODY_LIMIT: z
      .string()
      .trim()
      .regex(/^\d{1,4}(kb|mb)$/, 'must look like "100kb" or "1mb"')
      .default("100kb"),
    SWAGGER_ENABLED: booleanString.optional(),
    SHUTDOWN_TIMEOUT_MS: positiveInt(1_000, 120_000).default(10_000),
  })
  .superRefine((env, ctx) => {
    if (env.EMAIL_TRANSPORT === "smtp") {
      for (const key of ["SMTP_HOST", "EMAIL_FROM"] as const) {
        if (!env[key])
          ctx.addIssue({ code: "custom", path: [key], message: "is required with EMAIL_TRANSPORT=smtp" });
      }
    }
    if (env.MEDIA_STORAGE === "s3" && !env.S3_BUCKET) {
      ctx.addIssue({ code: "custom", path: ["S3_BUCKET"], message: "is required with MEDIA_STORAGE=s3" });
    }
    if (Boolean(env.S3_ACCESS_KEY_ID) !== Boolean(env.S3_SECRET_ACCESS_KEY)) {
      ctx.addIssue({
        code: "custom",
        path: ["S3_SECRET_ACCESS_KEY"],
        message: "S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY are set together or not at all",
      });
    }
    if (env.APP_ENV && env.NODE_ENV !== "production") {
      ctx.addIssue({ code: "custom", path: ["APP_ENV"], message: "is only used with NODE_ENV=production" });
    }
    if (env.NODE_ENV !== "production") return;
    const staging = env.APP_ENV === "staging";
    if (env.MEDIA_STORAGE === "s3" && !env.S3_KEY_PREFIX) {
      ctx.addIssue({
        code: "custom",
        path: ["S3_KEY_PREFIX"],
        message: 'is required in production and staging (e.g. "production" or "staging")',
      });
    }
    for (const key of ["STAFF_AUTH_SECRET", "STAFF_MFA_ENCRYPTION_KEY", "TICKET_QR_SECRET"] as const) {
      if (!env[key]) ctx.addIssue({ code: "custom", path: [key], message: "is required in production" });
    }
    if (env.EMAIL_TRANSPORT === "smtp" && env.SMTP_PASSWORD && !env.SMTP_USER) {
      ctx.addIssue({ code: "custom", path: ["SMTP_USER"], message: "is required with SMTP_PASSWORD" });
    }
    if (env.EMAIL_TRANSPORT === "dev-outbox") {
      ctx.addIssue({
        code: "custom",
        path: ["EMAIL_TRANSPORT"],
        message: "dev-outbox is refused in production; configure an email provider first (D7)",
      });
    }
    if (env.MEDIA_STORAGE === "local") {
      ctx.addIssue({
        code: "custom",
        path: ["MEDIA_STORAGE"],
        message: "local storage is refused in production; configure S3 storage first (D15)",
      });
    }
    if (env.PAYMENT_PROVIDER === "fake" && staging && !env.PAYMENT_FAKE_WEBHOOK_SECRET) {
      ctx.addIssue({
        code: "custom",
        path: ["PAYMENT_FAKE_WEBHOOK_SECRET"],
        message: "is required in staging (the gateway's test mode)",
      });
    }
    if (env.PAYMENT_PROVIDER === "fake" && !staging) {
      ctx.addIssue({
        code: "custom",
        path: ["PAYMENT_PROVIDER"],
        message: "the fake gateway is refused in production; configure the approved gateway first (D6)",
      });
    }
    if (!env.ADMIN_WEB_BASE_URL.startsWith("https://")) {
      ctx.addIssue({
        code: "custom",
        path: ["ADMIN_WEB_BASE_URL"],
        message: "must use https:// in production",
      });
    }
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
  /** NODE_ENV=production: every production hardening rule applies (staging included). */
  readonly isProduction: boolean;
  /** development | test | staging | production (D30). */
  readonly environment: "development" | "test" | "staging" | "production";
  /** NODE_ENV=production with APP_ENV=staging: production rules plus the gateway's test mode. */
  readonly isStaging: boolean;
  readonly role: Env["APP_ROLE"];
  readonly worker: { readonly healthHost: string; readonly healthPort: number };
  readonly host: string;
  readonly port: number;
  readonly logLevel: Env["LOG_LEVEL"];
  readonly database: {
    readonly url: string | undefined;
    readonly readyTimeoutMs: number;
    readonly poolMax: number;
    readonly poolTimeoutMs: number;
  };
  readonly staffAuth: {
    readonly secret: string;
    readonly mfaEncryptionKey: Buffer;
    /** Names of secrets generated for this process only (development/test without configuration). */
    readonly ephemeralSecrets: readonly string[];
  };
  readonly adminWebBaseUrl: string;
  readonly email: {
    readonly transport: "dev-outbox" | "smtp";
    readonly smtp: {
      readonly host: string;
      readonly port: number;
      readonly secure: boolean;
      readonly user: string | undefined;
      readonly password: string | undefined;
    } | null;
    readonly from: string;
  };
  readonly notifications: {
    readonly redisUrl: string | undefined;
    readonly pollIntervalSeconds: number;
    readonly maxAttempts: number;
    readonly retryBaseSeconds: number;
    readonly ratePerMinute: number;
    readonly recipientHourlyLimit: number;
    readonly opsEmail: string | undefined;
    readonly smsProvider: "fake";
    readonly pushProvider: "fake";
  };
  readonly media: {
    readonly storage: "local" | "s3";
    readonly localDir: string;
    readonly maxBytes: number;
    readonly s3: {
      readonly bucket: string;
      readonly region: string;
      readonly endpoint: string | undefined;
      readonly forcePathStyle: boolean;
      readonly accessKeyId: string | undefined;
      readonly secretAccessKey: string | undefined;
      readonly keyPrefix: string | undefined;
    } | null;
  };
  readonly http: {
    readonly corsAllowedOrigins: readonly string[];
    readonly trustProxy: false | "loopback" | number;
    readonly bodyLimit: string;
    readonly shutdownTimeoutMs: number;
  };
  readonly rateLimit: { readonly ttlSeconds: number; readonly max: number };
  readonly reports: { readonly maxConcurrentQueries: number; readonly queueTimeoutMs: number };
  readonly payments: {
    readonly provider: "fake";
    readonly fakeWebhookSecret: string;
    /** Names of secrets generated for this process only. */
    readonly ephemeralSecrets: readonly string[];
  };
  readonly booking: { readonly holdMinutes: number; readonly sweepIntervalSeconds: number };
  readonly tickets: {
    readonly qrSecret: string;
    /** Names of secrets generated for this process only. */
    readonly ephemeralSecrets: readonly string[];
  };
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
  const isStaging = isProduction && env.APP_ENV === "staging";
  return Object.freeze({
    nodeEnv: env.NODE_ENV,
    isProduction,
    environment: isProduction ? (isStaging ? "staging" : "production") : env.NODE_ENV,
    isStaging,
    role: env.APP_ROLE,
    worker: { healthHost: env.WORKER_HEALTH_HOST, healthPort: env.WORKER_HEALTH_PORT },
    host: env.HOST,
    port: env.PORT,
    logLevel: env.LOG_LEVEL,
    database: {
      url: env.DATABASE_URL,
      readyTimeoutMs: env.DATABASE_READY_TIMEOUT_MS,
      poolMax: env.DATABASE_POOL_MAX,
      poolTimeoutMs: env.DATABASE_POOL_TIMEOUT_MS,
    },
    // Outside production, missing secrets are generated per process: sessions and MFA enrolments then do
    // not survive a restart, and startup logs a warning naming them (never their values).
    staffAuth: {
      secret: env.STAFF_AUTH_SECRET ?? randomBytes(32).toString("base64url"),
      mfaEncryptionKey: env.STAFF_MFA_ENCRYPTION_KEY
        ? Buffer.from(env.STAFF_MFA_ENCRYPTION_KEY, "base64")
        : randomBytes(32),
      ephemeralSecrets: [
        ...(env.STAFF_AUTH_SECRET ? [] : ["STAFF_AUTH_SECRET"]),
        ...(env.STAFF_MFA_ENCRYPTION_KEY ? [] : ["STAFF_MFA_ENCRYPTION_KEY"]),
      ],
    },
    adminWebBaseUrl: env.ADMIN_WEB_BASE_URL,
    email: {
      transport: env.EMAIL_TRANSPORT,
      smtp:
        env.EMAIL_TRANSPORT === "smtp" && env.SMTP_HOST
          ? {
              host: env.SMTP_HOST,
              port: env.SMTP_PORT,
              secure: env.SMTP_SECURE,
              user: env.SMTP_USER,
              password: env.SMTP_PASSWORD,
            }
          : null,
      from: env.EMAIL_FROM ?? "Last Promise Events <no-reply@localhost>",
    },
    notifications: {
      redisUrl: env.REDIS_URL,
      pollIntervalSeconds: env.NOTIFICATION_POLL_INTERVAL_SECONDS,
      maxAttempts: env.NOTIFICATION_MAX_ATTEMPTS,
      retryBaseSeconds: env.NOTIFICATION_RETRY_BASE_SECONDS,
      ratePerMinute: env.NOTIFICATION_RATE_PER_MINUTE,
      recipientHourlyLimit: env.NOTIFICATION_RECIPIENT_HOURLY_LIMIT,
      opsEmail: env.NOTIFICATION_OPS_EMAIL?.toLowerCase(),
      smsProvider: env.SMS_PROVIDER,
      pushProvider: env.PUSH_PROVIDER,
    },
    media: {
      storage: env.MEDIA_STORAGE,
      localDir: env.MEDIA_LOCAL_DIR,
      maxBytes: env.MEDIA_MAX_BYTES,
      s3:
        env.MEDIA_STORAGE === "s3" && env.S3_BUCKET
          ? {
              bucket: env.S3_BUCKET,
              region: env.S3_REGION,
              endpoint: env.S3_ENDPOINT,
              forcePathStyle: env.S3_FORCE_PATH_STYLE,
              accessKeyId: env.S3_ACCESS_KEY_ID,
              secretAccessKey: env.S3_SECRET_ACCESS_KEY,
              keyPrefix: env.S3_KEY_PREFIX,
            }
          : null,
    },
    http: {
      corsAllowedOrigins: env.CORS_ALLOWED_ORIGINS,
      trustProxy: env.TRUST_PROXY,
      bodyLimit: env.BODY_LIMIT,
      shutdownTimeoutMs: env.SHUTDOWN_TIMEOUT_MS,
    },
    rateLimit: { ttlSeconds: env.RATE_LIMIT_TTL_SECONDS, max: env.RATE_LIMIT_MAX },
    reports: {
      // At least one connection stays free for everything else (a pool of 1 is the PGlite test setup).
      maxConcurrentQueries: Math.max(
        1,
        Math.min(env.REPORT_MAX_CONCURRENT_QUERIES, env.DATABASE_POOL_MAX - 1),
      ),
      queueTimeoutMs: env.REPORT_QUEUE_TIMEOUT_MS,
    },
    payments: {
      provider: env.PAYMENT_PROVIDER,
      fakeWebhookSecret: env.PAYMENT_FAKE_WEBHOOK_SECRET ?? randomBytes(32).toString("base64url"),
      ephemeralSecrets: env.PAYMENT_FAKE_WEBHOOK_SECRET ? [] : ["PAYMENT_FAKE_WEBHOOK_SECRET"],
    },
    booking: {
      holdMinutes: env.BOOKING_HOLD_MINUTES,
      sweepIntervalSeconds: env.BOOKING_SWEEP_INTERVAL_SECONDS,
    },
    tickets: {
      qrSecret: env.TICKET_QR_SECRET ?? randomBytes(32).toString("base64url"),
      ephemeralSecrets: env.TICKET_QR_SECRET ? [] : ["TICKET_QR_SECRET"],
    },
    swagger: { enabled: env.SWAGGER_ENABLED ?? !isProduction },
  });
}

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  type AppConfig,
  ConfigValidationError,
  loadConfig,
  productionWarnings,
} from "../src/config/index.js";

const PRODUCTION_READY_EXCEPT_PROVIDERS = {
  NODE_ENV: "production",
  DATABASE_URL: "postgresql://u@db/x",
  STAFF_AUTH_SECRET: "s".repeat(48),
  STAFF_MFA_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString("base64"),
  ADMIN_WEB_BASE_URL: "https://admin.example.com",
  TICKET_QR_SECRET: "t".repeat(40),
};

function problemsOf(env: Record<string, string>): readonly string[] {
  try {
    loadConfig(env);
  } catch (error) {
    assert.ok(error instanceof ConfigValidationError);
    return error.problems;
  }
  assert.fail("expected ConfigValidationError");
}

describe("configuration", () => {
  it("applies safe defaults in development", () => {
    const config = loadConfig({});
    assert.equal(config.nodeEnv, "development");
    assert.equal(config.host, "127.0.0.1");
    assert.equal(config.port, 4000);
    assert.equal(config.http.trustProxy, false);
    assert.deepEqual(config.http.corsAllowedOrigins, []);
    assert.equal(config.swagger.enabled, true);
    assert.equal(config.database.url, undefined);
    assert.equal(config.database.readyTimeoutMs, 2_000);
    assert.equal(config.database.poolTimeoutMs, 10_000);
    assert.ok(Object.isFrozen(config));
  });

  it("treats empty values as unset", () => {
    const config = loadConfig({ PORT: "", LOG_LEVEL: "  " });
    assert.equal(config.port, 4000);
    assert.equal(config.logLevel, "info");
  });

  it("refuses to start in production without the database, staff secrets, https admin URL, email provider, S3 storage and a real payment gateway", () => {
    assert.deepEqual(problemsOf({ NODE_ENV: "production" }), [
      "STAFF_AUTH_SECRET: is required in production",
      "STAFF_MFA_ENCRYPTION_KEY: is required in production",
      "TICKET_QR_SECRET: is required in production",
      "EMAIL_TRANSPORT: dev-outbox is refused in production; configure an email provider first (D7)",
      "MEDIA_STORAGE: local storage is refused in production; configure S3 storage first (D15)",
      "PAYMENT_PROVIDER: the fake gateway is refused in production; configure the approved gateway first (D6)",
      "ADMIN_WEB_BASE_URL: must use https:// in production",
      "DATABASE_URL: is required in production",
    ]);
    // Until an email provider (D7), S3 storage (D15) and the payment gateway (D6) exist there is no valid production configuration.
    assert.deepEqual(problemsOf(PRODUCTION_READY_EXCEPT_PROVIDERS), [
      "EMAIL_TRANSPORT: dev-outbox is refused in production; configure an email provider first (D7)",
      "MEDIA_STORAGE: local storage is refused in production; configure S3 storage first (D15)",
      "PAYMENT_PROVIDER: the fake gateway is refused in production; configure the approved gateway first (D6)",
    ]);
  });

  it("validates the staff auth secrets and generates per-process ones outside production", () => {
    assert.equal(problemsOf({ STAFF_AUTH_SECRET: "too-short" }).length, 1);
    assert.equal(problemsOf({ STAFF_MFA_ENCRYPTION_KEY: Buffer.alloc(16).toString("base64") }).length, 1);
    const generated = loadConfig({});
    assert.deepEqual([...generated.staffAuth.ephemeralSecrets].sort(), [
      "STAFF_AUTH_SECRET",
      "STAFF_MFA_ENCRYPTION_KEY",
    ]);
    assert.equal(generated.staffAuth.mfaEncryptionKey.length, 32);
    const fixed = loadConfig({
      STAFF_AUTH_SECRET: "x".repeat(40),
      STAFF_MFA_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
    });
    assert.deepEqual(fixed.staffAuth.ephemeralSecrets, []);
    assert.equal(
      loadConfig({ ADMIN_WEB_BASE_URL: "https://admin.example.com/" }).adminWebBaseUrl,
      "https://admin.example.com",
    );
  });

  it("never echoes values in error messages", () => {
    const problems = problemsOf({ DATABASE_URL: "mysql://admin:hunter2@db/x", PORT: "99999" });
    assert.equal(problems.length, 2);
    assert.ok(problems.every((problem) => !problem.includes("hunter2") && !problem.includes("99999")));
    assert.ok(problems.some((problem) => problem.startsWith("DATABASE_URL:")));
    assert.ok(problems.some((problem) => problem.startsWith("PORT:")));
  });

  it("refuses TRUST_PROXY=true (spoofable client IPs)", () => {
    assert.equal(problemsOf({ TRUST_PROXY: "true" }).length, 1);
    assert.equal(loadConfig({ TRUST_PROXY: "loopback" }).http.trustProxy, "loopback");
    assert.equal(loadConfig({ TRUST_PROXY: "1" }).http.trustProxy, 1);
  });

  it("validates CORS origins", () => {
    assert.deepEqual(
      loadConfig({ CORS_ALLOWED_ORIGINS: "https://admin.example.com, http://localhost:3001" }).http
        .corsAllowedOrigins,
      ["https://admin.example.com", "http://localhost:3001"],
    );
    assert.equal(problemsOf({ CORS_ALLOWED_ORIGINS: "*" }).length, 1);
    assert.equal(problemsOf({ CORS_ALLOWED_ORIGINS: "https://a.example.com/path" }).length, 1);
    assert.deepEqual(
      problemsOf({
        ...PRODUCTION_READY_EXCEPT_PROVIDERS,
        CORS_ALLOWED_ORIGINS: "http://admin.example.com",
      }).filter((problem) => !/^(EMAIL_TRANSPORT|MEDIA_STORAGE|PAYMENT_PROVIDER)/.test(problem)),
      ["CORS_ALLOWED_ORIGINS: must use https:// origins in production"],
    );
  });

  it("configures media storage (local driver outside production only)", () => {
    const config = loadConfig({});
    assert.deepEqual(config.media, {
      storage: "local",
      localDir: ".media-local",
      maxBytes: 5 * 1024 * 1024,
      s3: null,
    });
    assert.equal(problemsOf({ MEDIA_MAX_BYTES: "100" }).length, 1);
    assert.deepEqual(problemsOf({ MEDIA_STORAGE: "s3" }), ["S3_BUCKET: is required with MEDIA_STORAGE=s3"]);
  });

  it("configures S3 storage (D30): bucket required, keys in pairs, a key prefix in production and staging", () => {
    const config = loadConfig({
      MEDIA_STORAGE: "s3",
      S3_BUCKET: "lpe-staging-media",
      S3_ENDPOINT: "http://127.0.0.1:9000",
      S3_FORCE_PATH_STYLE: "true",
      S3_ACCESS_KEY_ID: "minio-user",
      S3_SECRET_ACCESS_KEY: "minio-secret-value",
      S3_KEY_PREFIX: "staging",
    });
    assert.deepEqual(config.media.s3, {
      bucket: "lpe-staging-media",
      region: "ap-south-1",
      endpoint: "http://127.0.0.1:9000",
      forcePathStyle: true,
      accessKeyId: "minio-user",
      secretAccessKey: "minio-secret-value",
      keyPrefix: "staging",
    });
    assert.deepEqual(problemsOf({ MEDIA_STORAGE: "s3", S3_BUCKET: "b-1", S3_ACCESS_KEY_ID: "only-one" }), [
      "S3_SECRET_ACCESS_KEY: S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY are set together or not at all",
    ]);
    assert.equal(problemsOf({ MEDIA_STORAGE: "s3", S3_BUCKET: "Bad_Bucket" }).length, 1);
    assert.equal(problemsOf({ MEDIA_STORAGE: "s3", S3_BUCKET: "b-1", S3_ENDPOINT: "ftp://x" }).length, 1);
    assert.ok(
      problemsOf({
        ...PRODUCTION_READY_EXCEPT_PROVIDERS,
        MEDIA_STORAGE: "s3",
        S3_BUCKET: "lpe-media",
      }).includes('S3_KEY_PREFIX: is required in production and staging (e.g. "production" or "staging")'),
    );
  });

  it("runs staging as production plus the gateway's test mode (APP_ENV=staging, D30)", () => {
    const staging = {
      ...PRODUCTION_READY_EXCEPT_PROVIDERS,
      APP_ENV: "staging",
      EMAIL_TRANSPORT: "smtp",
      SMTP_HOST: "smtp.example.com",
      EMAIL_FROM: "Staging <no-reply@example.com>",
      MEDIA_STORAGE: "s3",
      S3_BUCKET: "lpe-staging-media",
      S3_KEY_PREFIX: "staging",
    };
    // The fake gateway is allowed, but only with a persistent webhook secret.
    assert.deepEqual(problemsOf(staging), [
      "PAYMENT_FAKE_WEBHOOK_SECRET: is required in staging (the gateway's test mode)",
    ]);
    const config = loadConfig({ ...staging, PAYMENT_FAKE_WEBHOOK_SECRET: "w".repeat(40) });
    assert.equal(config.isProduction, true);
    assert.equal(config.isStaging, true);
    assert.equal(config.environment, "staging");
    assert.equal(config.swagger.enabled, false);
    assert.ok(productionWarnings(config).some((warning) => warning.startsWith("APP_ENV=staging")));
    // Every other production rule still applies in staging.
    assert.ok(
      problemsOf({ ...staging, EMAIL_TRANSPORT: "dev-outbox" }).some((p) => p.startsWith("EMAIL_TRANSPORT")),
    );
    assert.ok(problemsOf({ ...staging, MEDIA_STORAGE: "local" }).some((p) => p.startsWith("MEDIA_STORAGE")));
    assert.ok(
      problemsOf({ ...staging, ADMIN_WEB_BASE_URL: "http://a.example.com" }).some((p) =>
        p.startsWith("ADMIN_WEB_BASE_URL"),
      ),
    );
    // Production is never relaxed: APP_ENV=production (or unset) still refuses the fake gateway.
    for (const appEnv of [{ APP_ENV: "production" }, {}]) {
      const env = { ...staging, ...appEnv, PAYMENT_FAKE_WEBHOOK_SECRET: "w".repeat(40) } as Record<
        string,
        string
      >;
      if (!("APP_ENV" in appEnv)) delete env.APP_ENV;
      assert.deepEqual(problemsOf(env), [
        "PAYMENT_PROVIDER: the fake gateway is refused in production; configure the approved gateway first (D6)",
      ]);
    }
    assert.deepEqual(problemsOf({ APP_ENV: "staging" }), ["APP_ENV: is only used with NODE_ENV=production"]);
    assert.equal(loadConfig({}).environment, "development");
    assert.equal(loadConfig({ NODE_ENV: "test" }).environment, "test");
  });

  it("splits the API and the worker by APP_ROLE (D30)", () => {
    const defaults = loadConfig({});
    assert.equal(defaults.role, "all");
    assert.deepEqual(defaults.worker, { healthHost: "127.0.0.1", healthPort: 4101 });
    assert.equal(loadConfig({ APP_ROLE: "api" }).role, "api");
    assert.equal(loadConfig({ APP_ROLE: "worker", WORKER_HEALTH_PORT: "4201" }).worker.healthPort, 4201);
    assert.equal(problemsOf({ APP_ROLE: "both" }).length, 1);
  });

  it("configures bookings and the fake payment gateway (D25)", () => {
    const defaults = loadConfig({});
    assert.equal(defaults.payments.provider, "fake");
    assert.deepEqual(defaults.payments.ephemeralSecrets, ["PAYMENT_FAKE_WEBHOOK_SECRET"]);
    assert.equal(defaults.booking.holdMinutes, 10);
    assert.equal(defaults.booking.sweepIntervalSeconds, 60);
    const set = loadConfig({
      PAYMENT_FAKE_WEBHOOK_SECRET: "w".repeat(40),
      BOOKING_HOLD_MINUTES: "15",
      BOOKING_SWEEP_INTERVAL_SECONDS: "0",
    });
    assert.equal(set.payments.fakeWebhookSecret, "w".repeat(40));
    assert.deepEqual(set.payments.ephemeralSecrets, []);
    assert.equal(set.booking.holdMinutes, 15);
    assert.equal(set.booking.sweepIntervalSeconds, 0);
    assert.equal(problemsOf({ PAYMENT_PROVIDER: "razorpay" }).length, 1);
    assert.equal(problemsOf({ PAYMENT_FAKE_WEBHOOK_SECRET: "short" }).length, 1);
    assert.equal(problemsOf({ BOOKING_HOLD_MINUTES: "0" }).length, 1);
    assert.equal(problemsOf({ BOOKING_HOLD_MINUTES: "61" }).length, 1);
  });

  it("configures the ticket QR secret (D26): its own secret, generated per process outside production", () => {
    const defaults = loadConfig({});
    assert.deepEqual(defaults.tickets.ephemeralSecrets, ["TICKET_QR_SECRET"]);
    assert.ok(defaults.tickets.qrSecret.length >= 32);
    const set = loadConfig({ TICKET_QR_SECRET: "q".repeat(40) });
    assert.equal(set.tickets.qrSecret, "q".repeat(40));
    assert.deepEqual(set.tickets.ephemeralSecrets, []);
    assert.equal(problemsOf({ TICKET_QR_SECRET: "short" }).length, 1);
  });

  it("configures e-mail and the notification engine (D27): dev outbox by default, SMTP only when complete", () => {
    const defaults = loadConfig({});
    assert.equal(defaults.email.transport, "dev-outbox");
    assert.equal(defaults.email.smtp, null);
    assert.deepEqual(
      {
        redisUrl: defaults.notifications.redisUrl,
        pollIntervalSeconds: defaults.notifications.pollIntervalSeconds,
        maxAttempts: defaults.notifications.maxAttempts,
        retryBaseSeconds: defaults.notifications.retryBaseSeconds,
        ratePerMinute: defaults.notifications.ratePerMinute,
        recipientHourlyLimit: defaults.notifications.recipientHourlyLimit,
        smsProvider: defaults.notifications.smsProvider,
        pushProvider: defaults.notifications.pushProvider,
      },
      {
        redisUrl: undefined,
        pollIntervalSeconds: 5,
        maxAttempts: 5,
        retryBaseSeconds: 30,
        ratePerMinute: 60,
        recipientHourlyLimit: 10,
        smsProvider: "fake",
        pushProvider: "fake",
      },
    );
    const smtp = loadConfig({
      EMAIL_TRANSPORT: "smtp",
      SMTP_HOST: "smtp.example.com",
      SMTP_USER: "mailer",
      SMTP_PASSWORD: "not-a-real-password",
      EMAIL_FROM: "Last Promise Events <no-reply@example.com>",
      REDIS_URL: "rediss://cache.example.com:6380",
      NOTIFICATION_OPS_EMAIL: "Ops@Example.com",
    });
    assert.equal(smtp.email.transport, "smtp");
    assert.equal(smtp.email.smtp?.host, "smtp.example.com");
    assert.equal(smtp.email.smtp?.port, 587);
    assert.equal(smtp.email.smtp?.secure, false);
    assert.equal(smtp.notifications.redisUrl, "rediss://cache.example.com:6380");
    assert.equal(smtp.notifications.opsEmail, "ops@example.com");
    // SMTP needs a host and a sender; WhatsApp and real SMS providers are not configurable.
    assert.ok(problemsOf({ EMAIL_TRANSPORT: "smtp" }).length >= 2);
    assert.equal(problemsOf({ REDIS_URL: "http://cache" }).length, 1);
    assert.equal(problemsOf({ SMS_PROVIDER: "twilio" }).length, 1);
    assert.equal(problemsOf({ NOTIFICATION_MAX_ATTEMPTS: "0" }).length, 1);
    assert.equal(problemsOf({ NOTIFICATION_OPS_EMAIL: "not-an-email" }).length, 1);
    assert.equal(
      loadConfig({ NOTIFICATION_POLL_INTERVAL_SECONDS: "0" }).notifications.pollIntervalSeconds,
      0,
    );
  });

  it("warns at start-up when production does not trust its proxy (D29)", () => {
    // No production config loads yet (no real payment gateway), so the check is fed the two fields it reads.
    const production = (trustProxy: false | "loopback" | number) =>
      ({ isProduction: true, http: { trustProxy } }) as unknown as AppConfig;
    assert.deepEqual(productionWarnings(loadConfig({})), []);
    assert.equal(productionWarnings(production(false)).length, 1);
    assert.match(productionWarnings(production(false))[0]!, /^TRUST_PROXY is false/);
    assert.deepEqual(productionWarnings(production("loopback")), []);
    assert.deepEqual(productionWarnings(production(1)), []);
  });

  it("validates numeric and size limits", () => {
    assert.equal(problemsOf({ RATE_LIMIT_MAX: "0" }).length, 1);
    assert.equal(problemsOf({ BODY_LIMIT: "10gb" }).length, 1);
    assert.equal(loadConfig({ BODY_LIMIT: "1mb" }).http.bodyLimit, "1mb");
    assert.equal(problemsOf({ SWAGGER_ENABLED: "yes" }).length, 1);
  });
});

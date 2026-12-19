import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ConfigValidationError, loadConfig } from "../src/config/index.js";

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
    assert.ok(Object.isFrozen(config));
  });

  it("treats empty values as unset", () => {
    const config = loadConfig({ PORT: "", LOG_LEVEL: "  " });
    assert.equal(config.port, 4000);
    assert.equal(config.logLevel, "info");
  });

  it("requires DATABASE_URL in production and disables Swagger by default", () => {
    assert.deepEqual(problemsOf({ NODE_ENV: "production" }), ["DATABASE_URL: is required in production"]);
    const config = loadConfig({ NODE_ENV: "production", DATABASE_URL: "postgresql://u@db/x" });
    assert.equal(config.isProduction, true);
    assert.equal(config.swagger.enabled, false);
    assert.equal(
      loadConfig({ NODE_ENV: "production", DATABASE_URL: "postgresql://u@db/x", SWAGGER_ENABLED: "true" })
        .swagger.enabled,
      true,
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
        NODE_ENV: "production",
        DATABASE_URL: "postgresql://u@db/x",
        CORS_ALLOWED_ORIGINS: "http://admin.example.com",
      }),
      ["CORS_ALLOWED_ORIGINS: must use https:// origins in production"],
    );
  });

  it("validates numeric and size limits", () => {
    assert.equal(problemsOf({ RATE_LIMIT_MAX: "0" }).length, 1);
    assert.equal(problemsOf({ BODY_LIMIT: "10gb" }).length, 1);
    assert.equal(loadConfig({ BODY_LIMIT: "1mb" }).http.bodyLimit, "1mb");
    assert.equal(problemsOf({ SWAGGER_ENABLED: "yes" }).length, 1);
  });
});

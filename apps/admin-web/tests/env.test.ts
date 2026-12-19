import test from "node:test";
import assert from "node:assert/strict";

import { InvalidEnvironmentError, parseAdminEnv } from "../src/lib/env.ts";

const SECRET = "x".repeat(32);

test("defaults to api mode with nothing configured", () => {
  const env = parseAdminEnv({ NODE_ENV: "production" });
  assert.equal(env.ADMIN_AUTH_MODE, "api");
  assert.equal(env.ADMIN_API_BASE_URL, undefined);
});

test("empty strings count as unset", () => {
  const env = parseAdminEnv({ NODE_ENV: "development", ADMIN_AUTH_MODE: "", ADMIN_API_BASE_URL: "" });
  assert.equal(env.ADMIN_AUTH_MODE, "api");
  assert.equal(env.ADMIN_API_BASE_URL, undefined);
});

test("development placeholder is refused in production", () => {
  assert.throws(
    () =>
      parseAdminEnv({
        NODE_ENV: "production",
        ADMIN_AUTH_MODE: "development-placeholder",
        ADMIN_DEV_SESSION_SECRET: SECRET,
      }),
    (error: unknown) =>
      error instanceof InvalidEnvironmentError &&
      error.issues.some((issue) => issue.startsWith("ADMIN_AUTH_MODE")),
  );
});

test("development placeholder requires a 32+ character secret", () => {
  assert.throws(() => parseAdminEnv({ NODE_ENV: "development", ADMIN_AUTH_MODE: "development-placeholder" }));
  assert.throws(() =>
    parseAdminEnv({
      NODE_ENV: "development",
      ADMIN_AUTH_MODE: "development-placeholder",
      ADMIN_DEV_SESSION_SECRET: "short",
    }),
  );
  const env = parseAdminEnv({
    NODE_ENV: "development",
    ADMIN_AUTH_MODE: "development-placeholder",
    ADMIN_DEV_SESSION_SECRET: SECRET,
  });
  assert.equal(env.ADMIN_AUTH_MODE, "development-placeholder");
});

test("API URL must be https, or http on localhost only", () => {
  assert.equal(
    parseAdminEnv({ ADMIN_API_BASE_URL: "https://api.lastpromiseevents.com" }).ADMIN_API_BASE_URL,
    "https://api.lastpromiseevents.com",
  );
  assert.ok(parseAdminEnv({ ADMIN_API_BASE_URL: "http://localhost:4000" }));
  assert.throws(() => parseAdminEnv({ ADMIN_API_BASE_URL: "http://api.example.com" }));
  assert.throws(() => parseAdminEnv({ ADMIN_API_BASE_URL: "not a url" }));
});

test("unknown auth modes are rejected", () => {
  assert.throws(() => parseAdminEnv({ ADMIN_AUTH_MODE: "mock" }));
});

test("error messages never contain the secret value", () => {
  const secret = "super-secret-value-that-is-too-short";
  try {
    parseAdminEnv({
      NODE_ENV: "production",
      ADMIN_AUTH_MODE: "development-placeholder",
      ADMIN_DEV_SESSION_SECRET: secret,
    });
    assert.fail("expected an error");
  } catch (error) {
    assert.ok(error instanceof InvalidEnvironmentError);
    assert.ok(!error.message.includes(secret));
  }
});

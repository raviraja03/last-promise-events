import test from "node:test";
import assert from "node:assert/strict";

import { signDevSession, verifyDevSession, type DevSessionPayload } from "../src/lib/auth/session-token.ts";

const SECRET = "a".repeat(32);
const NOW = 1_800_000_000;
const payload: DevSessionPayload = {
  v: 1,
  kind: "development-placeholder",
  sub: "dev-placeholder",
  iat: NOW,
  exp: NOW + 3600,
};

test("a signed token verifies", async () => {
  const token = await signDevSession(payload, SECRET);
  assert.deepEqual(await verifyDevSession(token, SECRET, NOW + 10), payload);
});

test("a different secret is rejected", async () => {
  const token = await signDevSession(payload, SECRET);
  assert.equal(await verifyDevSession(token, "b".repeat(32), NOW + 10), null);
});

test("a tampered payload is rejected", async () => {
  const token = await signDevSession(payload, SECRET);
  const [, signature] = token.split(".");
  const forged = Buffer.from(JSON.stringify({ ...payload, sub: "someone-else" })).toString("base64url");
  assert.equal(await verifyDevSession(`${forged}.${signature}`, SECRET, NOW + 10), null);
});

test("expired and future-dated tokens are rejected", async () => {
  const token = await signDevSession(payload, SECRET);
  assert.equal(await verifyDevSession(token, SECRET, NOW + 3600), null);
  assert.equal(await verifyDevSession(token, SECRET, NOW - 120), null);
});

test("malformed tokens are rejected", async () => {
  for (const value of [undefined, "", "abc", "a.b.c", "!!!.???", "x".repeat(3000)]) {
    assert.equal(await verifyDevSession(value, SECRET, NOW), null, String(value).slice(0, 20));
  }
});

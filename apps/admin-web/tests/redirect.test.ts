import test from "node:test";
import assert from "node:assert/strict";

import { safeRedirectPath } from "../src/lib/auth/redirect.ts";

test("same-origin paths are kept", () => {
  assert.equal(safeRedirectPath("/events"), "/events");
  assert.equal(safeRedirectPath("/crm/leads?status=open"), "/crm/leads?status=open");
});

test("open-redirect attempts fall back to /", () => {
  for (const value of [
    "https://evil.example",
    "//evil.example",
    "/\\evil.example",
    "javascript:alert(1)",
    "events",
    "/a\nb",
    "",
    undefined,
    null,
    ["/events"],
  ]) {
    assert.equal(safeRedirectPath(value), "/", String(value));
  }
});

test("the login page itself is never a redirect target", () => {
  assert.equal(safeRedirectPath("/login"), "/");
  assert.equal(safeRedirectPath("/login?next=/x"), "/");
});

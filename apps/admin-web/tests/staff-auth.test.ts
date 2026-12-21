import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  ACCESS_COOKIE_SKEW_SECONDS,
  ALL_SESSION_COOKIES,
  clearedCookieWrites,
  decodeMfaChallenge,
  encodeMfaChallenge,
  REFRESH_COOKIE,
  SESSION_COOKIE,
  sessionCookieWrites,
} from "../src/lib/auth/cookies.ts";
import { clientIpFrom, messageOf, roleLabelOf } from "../src/lib/auth/staff-api.ts";

const TOKEN = `lpsc_${"a".repeat(43)}`;

describe("staff session cookies", () => {
  it("are __Host-, HttpOnly, Secure, SameSite=Strict, and expire with the API's tokens", () => {
    const now = Date.parse("2026-12-20T10:00:00Z");
    const writes = sessionCookieWrites(
      {
        accessToken: "lpsa_x",
        accessExpiresAt: "2026-12-20T10:15:00Z",
        refreshToken: "lpsr_y",
        absoluteExpiresAt: "2026-12-20T22:00:00Z",
      },
      now,
    );
    const access = writes.find((write) => write.name === SESSION_COOKIE.api)!;
    const refresh = writes.find((write) => write.name === REFRESH_COOKIE)!;
    assert.equal(access.options.maxAge, 15 * 60 - ACCESS_COOKIE_SKEW_SECONDS);
    assert.equal(refresh.options.maxAge, 12 * 60 * 60);
    for (const write of writes) {
      assert.ok(write.name.startsWith("__Host-"));
      assert.deepEqual(
        { ...write.options, maxAge: 0 },
        { httpOnly: true, secure: true, sameSite: "strict", path: "/", maxAge: 0 },
      );
    }
    assert.ok(ALL_SESSION_COOKIES.includes(SESSION_COOKIE["development-placeholder"]));
  });

  it("never sets a negative lifetime", () => {
    const [access] = sessionCookieWrites({
      accessToken: "a",
      accessExpiresAt: "2000-01-01T00:00:00Z",
      refreshToken: "r",
      absoluteExpiresAt: "2000-01-01T00:00:00Z",
    });
    assert.equal(access!.options.maxAge, 0);
  });

  it("round-trips the MFA challenge and rejects anything else", () => {
    assert.deepEqual(decodeMfaChallenge(encodeMfaChallenge({ step: "enrol", token: TOKEN })), {
      step: "enrol",
      token: TOKEN,
    });
    for (const value of [
      undefined,
      "",
      TOKEN,
      `login.${TOKEN}`,
      `verify.lpsa_${"a".repeat(43)}`,
      `verify.${TOKEN}x`,
    ]) {
      assert.equal(decodeMfaChallenge(value), null, String(value));
    }
  });

  it("are cleared with the attributes they were set with, so browsers accept the __Host- expiry", () => {
    const cleared = clearedCookieWrites();
    assert.deepEqual(
      cleared.map((write) => write.name),
      ALL_SESSION_COOKIES,
    );
    for (const write of cleared) {
      assert.equal(write.value, "");
      assert.equal(write.options.maxAge, 0);
      assert.equal(write.options.path, "/");
      // A __Host- Set-Cookie without Secure is rejected, which would leave the cookie in the browser.
      assert.equal(write.options.secure, write.name.startsWith("__Host-"), write.name);
    }
    assert.equal(
      cleared.find((write) => write.name === SESSION_COOKIE["development-placeholder"])?.options.secure,
      false,
    );
  });
});

describe("staff API helpers", () => {
  it("forwards the proxy-reported client IP, never a client-supplied first hop", () => {
    assert.equal(
      clientIpFrom(new Headers({ "x-real-ip": "203.0.113.9", "x-forwarded-for": "1.2.3.4" })),
      "203.0.113.9",
    );
    assert.equal(clientIpFrom(new Headers({ "x-forwarded-for": "1.2.3.4, 198.51.100.7" })), "198.51.100.7");
    assert.equal(clientIpFrom(new Headers()), undefined);
  });

  it("labels roles for the user menu", () => {
    assert.equal(roleLabelOf(["viewer"], true), "Super Admin");
    assert.equal(roleLabelOf([], false), "No role");
    assert.equal(roleLabelOf(["marketing_manager"], false), "Marketing Manager");
    assert.equal(roleLabelOf(["sales_manager", "viewer"], false), "Sales Manager +1");
  });

  it("never shows internal details, but keeps the reference", () => {
    assert.match(
      messageOf({
        ok: false,
        status: 503,
        code: "SERVICE_UNAVAILABLE",
        message: "Unavailable.",
        requestId: "r-1",
      }),
      /reference r-1/,
    );
    assert.match(
      messageOf({ ok: false, status: 429, code: "RATE_LIMITED", message: "x" }),
      /Too many attempts/,
    );
  });
});

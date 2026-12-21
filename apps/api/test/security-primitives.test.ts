import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { describe, it } from "node:test";

import {
  base32Decode,
  base32Encode,
  decrypt,
  encrypt,
  generateRecoveryCodes,
  generateToken,
  hashPassword,
  hotp,
  looksLikeToken,
  needsRehash,
  normaliseRecoveryCode,
  totpAt,
  verifyPassword,
  verifyTotp,
} from "../src/infrastructure/security/index.js";
import { evaluate, type Grant, type GrantSet, withinCeiling } from "../src/modules/rbac/index.js";

const RFC_SECRET = Buffer.from("12345678901234567890");

describe("security primitives", () => {
  it("HOTP matches the RFC 4226 test vectors", () => {
    const expected = [
      "755224",
      "287082",
      "359152",
      "969429",
      "338314",
      "254676",
      "287922",
      "162583",
      "399871",
      "520489",
    ];
    expected.forEach((code, counter) => assert.equal(hotp(RFC_SECRET, counter), code));
  });

  it("TOTP matches the RFC 6238 SHA-1 vectors (8 digits) and refuses replays", () => {
    const vectors: [number, string][] = [
      [59, "94287082"],
      [1111111109, "07081804"],
      [1111111111, "14050471"],
      [1234567890, "89005924"],
      [2000000000, "69279037"],
    ];
    for (const [seconds, code] of vectors) assert.equal(hotp(RFC_SECRET, Math.floor(seconds / 30), 8), code);

    const secret = base32Encode(RFC_SECRET);
    assert.deepEqual(base32Decode(secret), RFC_SECRET);
    const now = 1_700_000_000_000;
    const code = totpAt(secret, now);
    const step = verifyTotp(secret, code, { atMs: now });
    assert.equal(step, Math.floor(now / 30_000));
    assert.equal(verifyTotp(secret, code, { atMs: now, lastUsedStep: step }), null, "same step twice");
    assert.equal(
      verifyTotp(secret, totpAt(secret, now - 90_000), { atMs: now }),
      null,
      "outside the ±1 window",
    );
    assert.equal(verifyTotp(secret, "12345", { atMs: now }), null);
  });

  it("recovery codes are unique and normalise for entry", () => {
    const codes = generateRecoveryCodes();
    assert.equal(new Set(codes).size, 10);
    for (const code of codes) assert.match(code, /^[a-z2-9]{5}-[a-z2-9]{5}$/);
    assert.equal(normaliseRecoveryCode(" ABCDE-fghjk "), normaliseRecoveryCode("abcdefghjk"));
  });

  it("AES-256-GCM refuses tampering and the wrong associated data", () => {
    const key = randomBytes(32);
    const payload = encrypt(key, "JBSWY3DPEHPK3PXP", "mfa:a");
    assert.equal(decrypt(key, payload, "mfa:a"), "JBSWY3DPEHPK3PXP");
    assert.throws(() => decrypt(key, payload, "mfa:b"));
    assert.throws(() => decrypt(randomBytes(32), payload, "mfa:a"));
    const parts = payload.split(".");
    const flipped = Buffer.from(parts[3]!, "base64url");
    flipped[0] = flipped[0]! ^ 1;
    assert.throws(() =>
      decrypt(key, [...parts.slice(0, 3), flipped.toString("base64url")].join("."), "mfa:a"),
    );
  });

  it("Argon2id hashes verify, never store the password and flag weaker parameters", async () => {
    const hash = await hashPassword("correct horse battery");
    assert.match(hash, /^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    assert.ok(!hash.includes("correct horse"));
    assert.equal(await verifyPassword("correct horse battery", hash), true);
    assert.equal(await verifyPassword("wrong horse battery", hash), false);
    assert.equal(await verifyPassword("anything", "not-a-hash"), false);
    assert.equal(needsRehash(hash), false);
    assert.equal(needsRehash(hash.replace("m=19456", "m=8192")), true);
  });

  it("opaque tokens carry their kind and 256 random bits", () => {
    const token = generateToken("staffAccess");
    assert.match(token, /^lpsa_[A-Za-z0-9_-]{43}$/);
    assert.ok(looksLikeToken("staffAccess", token));
    assert.ok(!looksLikeToken("staffRefresh", token));
    assert.ok(!looksLikeToken("staffAccess", `${token}x`));
    assert.notEqual(generateToken("staffAccess"), token);
  });
});

const grant = (permissionKey: string, scopeType: Grant["scopeType"], extra: Partial<Grant> = {}): Grant => ({
  permissionKey,
  scopeType,
  source: { kind: "role", roleKey: "r" },
  ...extra,
});

function grantSet(overrides: Partial<GrantSet> = {}): GrantSet {
  return {
    staffId: "s1",
    active: true,
    mfaSatisfied: true,
    isSuperAdmin: false,
    roleKeys: ["r"],
    allows: [],
    denies: [],
    scopes: { DEPARTMENT: ["dept-a"], CITY: [], EVENT: [] },
    ...overrides,
  };
}

describe("RBAC evaluator precedence (ADR-007)", () => {
  it("denies when inactive or MFA is unsatisfied, even for Super Admin", () => {
    assert.equal(evaluate(grantSet({ active: false, isSuperAdmin: true }), "audit.read").reason, "INACTIVE");
    assert.equal(
      evaluate(grantSet({ mfaSatisfied: false, isSuperAdmin: true }), "audit.read").reason,
      "MFA_REQUIRED",
    );
  });

  it("Super Admin is allowed by its flag; no grant means deny", () => {
    assert.equal(evaluate(grantSet({ isSuperAdmin: true }), "rbac.roles.manage").allowed, true);
    assert.equal(evaluate(grantSet(), "rbac.roles.manage").reason, "NO_GRANT");
  });

  it("an explicit deny beats any allow", () => {
    const set = grantSet({
      allows: [grant("rbac.users.read", "GLOBAL")],
      denies: [grant("rbac.users.read", "GLOBAL", { source: { kind: "override", overrideId: "o" } })],
    });
    assert.equal(evaluate(set, "rbac.users.read").reason, "EXPLICIT_DENY");
    assert.equal(evaluate(set, "rbac.users.read", { departmentId: "dept-a" }).reason, "EXPLICIT_DENY");
  });

  it("department scope admits only the holder's departments", () => {
    const set = grantSet({ allows: [grant("rbac.users.read", "DEPARTMENT")] });
    assert.equal(evaluate(set, "rbac.users.read", { departmentId: "dept-a" }).allowed, true);
    assert.equal(evaluate(set, "rbac.users.read", { departmentId: "dept-b" }).reason, "OUT_OF_SCOPE");
    assert.equal(evaluate(set, "rbac.users.read", { departmentId: null }).reason, "OUT_OF_SCOPE");
    const list = evaluate(set, "rbac.users.read");
    assert.equal(list.allowed, true);
    assert.equal(list.filter?.allow.global, false);
  });

  it("delegation ceiling: only what you hold, at no wider a scope", () => {
    const set = grantSet({ allows: [grant("rbac.users.read", "DEPARTMENT")] });
    assert.equal(withinCeiling(set, { permissionKey: "rbac.users.read", scopeType: "DEPARTMENT" }), true);
    assert.equal(withinCeiling(set, { permissionKey: "rbac.users.read", scopeType: "GLOBAL" }), false);
    assert.equal(withinCeiling(set, { permissionKey: "audit.read", scopeType: "GLOBAL" }), false);
    assert.equal(
      withinCeiling(grantSet({ isSuperAdmin: true, mfaSatisfied: false }), {
        permissionKey: "audit.read",
        scopeType: "GLOBAL",
      }),
      false,
    );
  });
});

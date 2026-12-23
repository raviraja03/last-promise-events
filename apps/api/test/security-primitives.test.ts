import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { describe, it } from "node:test";

import {
  decrypt,
  encrypt,
  generateToken,
  hashPassword,
  looksLikeToken,
  needsRehash,
  verifyPassword,
} from "../src/infrastructure/security/index.js";
import { evaluate, type Grant, type GrantSet, withinCeiling } from "../src/modules/rbac/index.js";

describe("security primitives", () => {
  it("AES-256-GCM refuses tampering and the wrong associated data", () => {
    const key = randomBytes(32);
    const payload = encrypt(key, "sealed-value", "replay:a");
    assert.equal(decrypt(key, payload, "replay:a"), "sealed-value");
    assert.throws(() => decrypt(key, payload, "replay:b"));
    assert.throws(() => decrypt(randomBytes(32), payload, "replay:a"));
    const parts = payload.split(".");
    const flipped = Buffer.from(parts[3]!, "base64url");
    flipped[0] = flipped[0]! ^ 1;
    assert.throws(() =>
      decrypt(key, [...parts.slice(0, 3), flipped.toString("base64url")].join("."), "replay:a"),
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
    isSuperAdmin: false,
    roleKeys: ["r"],
    allows: [],
    denies: [],
    scopes: { DEPARTMENT: ["dept-a"], CITY: [], EVENT: [] },
    ...overrides,
  };
}

describe("RBAC evaluator precedence (ADR-007)", () => {
  it("denies when inactive, even for Super Admin", () => {
    assert.equal(evaluate(grantSet({ active: false, isSuperAdmin: true }), "audit.read").reason, "INACTIVE");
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
      withinCeiling(grantSet({ isSuperAdmin: true, active: false }), {
        permissionKey: "audit.read",
        scopeType: "GLOBAL",
      }),
      false,
    );
  });
});

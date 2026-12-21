import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { DRAFT_ROLE_MATRIX } from "../src/cli/rbac-draft-matrix.js";
import { PERMISSIONS, ROLE_TEMPLATES } from "../src/modules/rbac/index.js";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..");

/** Kept for Super Admin in the draft (RBAC_DRAFT_ROLE_MATRIX.md, "Reserved for Super Admin"). */
const SUPER_ADMIN_ONLY = new Set(["rbac.roles.manage", "rbac.overrides.manage", "rbac.users.mfa_reset"]);

describe("draft role matrix (D9, not applied)", () => {
  it("matches docs/architecture/RBAC_DRAFT_ROLE_MATRIX.md exactly", () => {
    const doc = readFileSync(join(repoRoot, "docs", "architecture", "RBAC_DRAFT_ROLE_MATRIX.md"), "utf8");
    const rows = [...doc.matchAll(/^\| `([a-z_]+)` \| `([a-z_.]+)` \| ([A-Z_]+) \|$/gm)].map(
      (m) => `${m[1]} ${m[2]} ${m[3]}`,
    );
    const code = Object.entries(DRAFT_ROLE_MATRIX).flatMap(([role, grants]) =>
      grants.map((g) => `${role} ${g.permissionKey} ${g.scopeType}`),
    );
    assert.deepEqual(rows.sort(), code.sort());
  });

  it("uses only registered permissions at allowed scopes, never super_admin, and covers every other template", () => {
    const registry = new Map(PERMISSIONS.map((permission) => [permission.key, permission]));
    assert.ok(!("super_admin" in DRAFT_ROLE_MATRIX));
    assert.deepEqual(
      Object.keys(DRAFT_ROLE_MATRIX).sort(),
      ROLE_TEMPLATES.filter((template) => !template.isSuperAdmin)
        .map((template) => template.key)
        .sort(),
    );
    for (const grants of Object.values(DRAFT_ROLE_MATRIX)) {
      for (const grant of grants) {
        const definition = registry.get(grant.permissionKey);
        assert.ok(definition, grant.permissionKey);
        assert.ok(
          (definition.scopes as readonly string[]).includes(grant.scopeType),
          `${grant.permissionKey}@${grant.scopeType}`,
        );
        assert.ok(
          !SUPER_ADMIN_ONLY.has(grant.permissionKey),
          `${grant.permissionKey} stays with Super Admin in the draft`,
        );
      }
    }
  });
});

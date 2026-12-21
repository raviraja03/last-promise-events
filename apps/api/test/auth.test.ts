import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { isPermissionKey, type Principal, RequirePermission } from "../src/common/auth/index.js";
import { getJson, startApp } from "./helpers.js";

function authenticatorFor(principal: Principal | null) {
  return { authenticate: async () => principal };
}

const staff = (permissions: string[]): Principal => ({
  kind: "staff",
  id: "staff-1",
  permissions: new Set(permissions),
  isSuperAdmin: false,
  roleKeys: [],
});

describe("authentication and permission guards", () => {
  it("without a valid session: protected and self-service routes are 401, public routes open", async () => {
    const running = await startApp();
    try {
      const secure = await fetch(`${running.baseUrl}/api/v1/probe/secure`);
      assert.equal(secure.status, 401);
      assert.equal((await getJson(secure)).error.code, "UNAUTHENTICATED");
      // A bearer value that is not a staff access token never reaches the session store.
      const withToken = await fetch(`${running.baseUrl}/api/v1/probe/secure`, {
        headers: { Authorization: "Bearer anything" },
      });
      assert.equal(withToken.status, 401);
      assert.equal((await fetch(`${running.baseUrl}/api/v1/probe/self`)).status, 401);
      assert.equal((await fetch(`${running.baseUrl}/api/v1/health/live`)).status, 200);
    } finally {
      await running.close();
    }
  });

  it("refuses a principal without the permission (403) and admits one with it", async () => {
    const without = await startApp({ authenticator: authenticatorFor(staff(["probe.write"])) });
    try {
      const response = await fetch(`${without.baseUrl}/api/v1/probe/secure`);
      assert.equal(response.status, 403);
      assert.equal((await getJson(response)).error.code, "FORBIDDEN");
    } finally {
      await without.close();
    }

    const withPermission = await startApp({ authenticator: authenticatorFor(staff(["probe.read"])) });
    try {
      const response = await fetch(`${withPermission.baseUrl}/api/v1/probe/secure`);
      assert.equal(response.status, 200);
      assert.deepEqual((await getJson(response)).data, { id: "staff-1" });
    } finally {
      await withPermission.close();
    }
  });

  it("denies by default: a route with neither @Public nor @RequirePermission is 403 even for staff", async () => {
    const running = await startApp({ authenticator: authenticatorFor(staff(["probe.read"])) });
    try {
      const response = await fetch(`${running.baseUrl}/api/v1/probe/undecorated`);
      assert.equal(response.status, 403);
      assert.ok(!JSON.stringify(await getJson(response)).includes("reached"));
    } finally {
      await running.close();
    }
  });

  it("validates permission keys at decoration time (ADR-007)", () => {
    for (const key of [
      "crm.leads.read",
      "reports.export",
      "bookings.support",
      "tickets.check_in",
      "rbac.users.mfa_reset",
    ])
      assert.ok(isPermissionKey(key), key);
    for (const key of [
      "crm",
      "crm.*",
      "CRM.read",
      "crm.leads.read.extra",
      "crm..read",
      "crm.read ",
      "crm-leads.read",
      "1crm.read",
    ]) {
      assert.ok(!isPermissionKey(key), key);
    }
    assert.throws(() => RequirePermission("crm.*"), /Invalid permission key/);
  });
});

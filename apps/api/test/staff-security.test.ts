import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

import { BootstrapRefused, createFirstSuperAdmin } from "../src/cli/super-admin.js";
import { isDirectLoopbackRequest } from "../src/infrastructure/email/dev-outbox.controller.js";
import { PrismaService } from "../src/infrastructure/prisma/index.js";
import { PERMISSION_KEYS } from "../src/modules/rbac/index.js";
import { StaffAdminService } from "../src/modules/users/index.js";
import { type RunningApp, startApp } from "./helpers.js";
import { startTestDatabase, type TestDatabase } from "./support/database.js";
import { freshIp, type Reply, signIn, StaffApi, StaffUser } from "./support/staff-api.js";

/**
 * Phase 4 security tests against the real API, real migrations and a real (in-memory) PostgreSQL.
 * The scenarios run in order and share state: each builds on the accounts the previous ones created.
 */

const PASSWORD = "a-long-test-password-1";
const REASON = "Security test scenario";

const sa1 = new StaffUser("sa1@example.test", PASSWORD);
const sa2 = new StaffUser("sa2@example.test", PASSWORD);
const viewer = new StaffUser("viewer@example.test", PASSWORD);
const manager = new StaffUser("manager@example.test", PASSWORD);
const lead = new StaffUser("lead@example.test", PASSWORD);
const other = new StaffUser("other@example.test", PASSWORD);

const roleIds: Record<string, string> = {};
const departmentIds: Record<string, string> = {};

let database: TestDatabase;
let running: RunningApp;
let api: StaffApi;
let prisma: PrismaService;

function expectError(reply: Reply, status: number, code: string, detailCode?: string): void {
  assert.equal(reply.status, status, JSON.stringify(reply.body));
  assert.equal(reply.body.success, false);
  assert.equal(reply.body.error.code, code);
  if (detailCode) {
    assert.ok(
      (reply.body.error.details as { code?: string }[]).some((detail) => detail.code === detailCode),
      `expected detail ${detailCode}: ${JSON.stringify(reply.body.error)}`,
    );
  }
}

async function invite(
  by: StaffUser,
  user: StaffUser,
  fullName: string,
  extra: Record<string, unknown> = {},
): Promise<string> {
  const reply = await api.post(
    "/admin/staff/invitations",
    { email: user.email, fullName, reason: REASON, ...extra },
    by.accessToken,
  );
  assert.equal(reply.status, 201, JSON.stringify(reply.body));
  const token = await api.outboxToken(user.email, "staff-invitation");
  const accepted = await api.post("/admin/auth/invitations/accept", { token, password: user.password });
  assert.equal(accepted.status, 200, JSON.stringify(accepted.body));
  return reply.body.data.staff.id as string;
}

async function createRole(
  key: string,
  grants: { permissionKey: string; scopeType: string }[],
): Promise<string> {
  const created = await api.post(
    "/admin/roles",
    { key, name: key.replace(/_/g, " "), reason: REASON },
    sa1.accessToken,
  );
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const id = created.body.data.id as string;
  const replaced = await api.call("PUT", `/admin/roles/${id}/grants`, {
    token: sa1.accessToken,
    body: { grants, reason: REASON },
  });
  assert.equal(replaced.status, 200, JSON.stringify(replaced.body));
  roleIds[key] = id;
  return id;
}

describe("staff authentication and RBAC security (Phase 4)", () => {
  before(async () => {
    database = await startTestDatabase();
    running = await startApp({
      probes: false,
      env: {
        DATABASE_URL: database.url,
        DATABASE_POOL_MAX: database.poolMax,
        TRUST_PROXY: "loopback",
        RATE_LIMIT_MAX: "10000",
        STAFF_AUTH_SECRET: "test-only-staff-auth-secret-0123456789abcdef",
        STAFF_MFA_ENCRYPTION_KEY: Buffer.alloc(32, 9).toString("base64"),
      },
    });
    api = new StaffApi(running.baseUrl);
    prisma = running.app.get(PrismaService);
    const roles = await prisma.client.rbacRole.findMany();
    assert.equal(roles.length, 0, "the database starts empty");
    await createFirstSuperAdmin(prisma.client, {
      email: sa1.email,
      fullName: "First Admin",
      password: sa1.password,
    });
    for (const role of await prisma.client.rbacRole.findMany()) roleIds[role.key] = role.id;
  });

  after(async () => {
    await running?.close();
    await database?.stop();
  });

  it("seeds ten role templates and the registry, with grants on none of them (D9 pending)", async () => {
    const roles = await prisma.client.rbacRole.findMany({ include: { grants: true } });
    assert.deepEqual(roles.map((role) => role.key).sort(), [
      "admin",
      "check_in_staff",
      "event_manager",
      "finance_manager",
      "marketing_manager",
      "sales_executive",
      "sales_manager",
      "super_admin",
      "support_executive",
      "viewer",
    ]);
    assert.ok(roles.every((role) => role.grants.length === 0));
    assert.deepEqual(
      roles.filter((role) => role.isSuperAdmin).map((role) => role.key),
      ["super_admin"],
    );
    assert.equal(await prisma.client.rbacPermission.count(), PERMISSION_KEYS.length);
  });

  it("refuses unauthenticated and forged access (deny by default)", async () => {
    expectError(await api.get("/admin/staff"), 401, "UNAUTHENTICATED");
    expectError(await api.get("/admin/staff", "not-a-token"), 401, "UNAUTHENTICATED");
    expectError(await api.get("/admin/staff", `lpsa_${"A".repeat(43)}`), 401, "UNAUTHENTICATED");
    expectError(await api.get("/admin/auth/session"), 401, "UNAUTHENTICATED");
    expectError(await api.get("/admin/audit-logs"), 401, "UNAUTHENTICATED");
  });

  it("the dev outbox answers only direct loopback requests, never forwarded ones (D29)", async () => {
    assert.equal((await api.outbox()).status, 200);
    const forwarded: Record<string, string>[] = [
      { "X-Forwarded-For": "203.0.113.7" },
      { Forwarded: "for=203.0.113.7" },
      { "X-Real-IP": "203.0.113.7" },
    ];
    for (const header of forwarded) {
      expectError(await api.outbox(header), 404, "NOT_FOUND");
    }
    assert.equal(
      isDirectLoopbackRequest({ socket: { remoteAddress: "10.0.0.5" }, headers: {} } as never),
      false,
    );
    assert.equal(
      isDirectLoopbackRequest({ socket: { remoteAddress: undefined }, headers: {} } as never),
      false,
    );
    assert.equal(isDirectLoopbackRequest({ socket: { remoteAddress: "::1" }, headers: {} } as never), true);
  });

  it("bootstrap: seed:super-admin refuses once a Super Admin exists", async () => {
    await assert.rejects(
      createFirstSuperAdmin(prisma.client, {
        email: "second@example.test",
        fullName: "Second",
        password: PASSWORD,
      }),
      BootstrapRefused,
    );
  });

  it("MFA enrolment is mandatory for a Super Admin before any session exists", async () => {
    const login = await api.post("/admin/auth/login", { email: sa1.email, password: sa1.password });
    assert.equal(login.status, 200);
    assert.equal(login.body.data.status, "MFA_ENROLMENT_REQUIRED");
    assert.equal(login.body.data.accessToken, undefined);
    const challengeToken = login.body.data.challengeToken as string;
    // An enrolment challenge is not a sign-in challenge.
    expectError(
      await api.post("/admin/auth/mfa/verify", { challengeToken, code: "123456" }),
      400,
      "INVALID_TOKEN",
    );
    const start = await api.post("/admin/auth/mfa/enrol/start", { challengeToken });
    assert.match(start.body.data.otpauthUri as string, /^otpauth:\/\/totp\//);
    expectError(
      await api.post("/admin/auth/mfa/enrol/confirm", { challengeToken, code: "000000" }),
      401,
      "INVALID_CREDENTIALS",
    );
    sa1.secret = start.body.data.secret as string;
    const confirm = await api.post("/admin/auth/mfa/enrol/confirm", { challengeToken, code: sa1.nextCode() });
    assert.equal(confirm.status, 200, JSON.stringify(confirm.body));
    assert.equal((confirm.body.data.recoveryCodes as string[]).length, 10);
    sa1.recoveryCodes = confirm.body.data.recoveryCodes as string[];
    sa1.adopt(confirm.body.data);
    // The challenge is single use.
    expectError(
      await api.post("/admin/auth/mfa/enrol/confirm", { challengeToken, code: "000000" }),
      400,
      "INVALID_TOKEN",
    );

    const session = await api.get("/admin/auth/session", sa1.accessToken);
    assert.equal(session.status, 200);
    assert.equal(session.body.data.isSuperAdmin, true);
    assert.equal(session.body.data.staff.mfaEnabled, true);
    assert.equal((session.body.data.permissions as string[]).length, PERMISSION_KEYS.length);
    sa1.id = session.body.data.staff.id as string;
  });

  it("MFA sign-in: wrong and replayed codes fail; a recovery code works once", async () => {
    const challenge = async () =>
      (await api.post("/admin/auth/login", { email: sa1.email, password: sa1.password })).body.data;
    const first = await challenge();
    assert.equal(first.status, "MFA_REQUIRED");
    expectError(
      await api.post("/admin/auth/mfa/verify", { challengeToken: first.challengeToken, code: "000000" }),
      401,
      "INVALID_CREDENTIALS",
    );
    // The code accepted at enrolment cannot be used again.
    const { totpAt } = await import("../src/infrastructure/security/index.js");
    const replayed = totpAt(sa1.secret!, sa1.lastStep * 30_000);
    expectError(
      await api.post("/admin/auth/mfa/verify", { challengeToken: first.challengeToken, code: replayed }),
      401,
      "INVALID_CREDENTIALS",
    );

    const recoveryCode = sa1.recoveryCodes.shift()!;
    const ok = await api.post("/admin/auth/mfa/verify", {
      challengeToken: first.challengeToken,
      recoveryCode,
    });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.data.status, "AUTHENTICATED");
    const second = await challenge();
    expectError(
      await api.post("/admin/auth/mfa/verify", { challengeToken: second.challengeToken, recoveryCode }),
      401,
      "INVALID_CREDENTIALS",
    );
  });

  it("onboards by invitation only: single-use link, password rules, no sign-in before acceptance", async () => {
    const invited = await api.post(
      "/admin/staff/invitations",
      { email: viewer.email, fullName: "View Only", roleIds: [roleIds.viewer], reason: REASON },
      sa1.accessToken,
    );
    assert.equal(invited.status, 201, JSON.stringify(invited.body));
    assert.equal(invited.body.data.staff.status, "INVITED");
    expectError(
      await api.post("/admin/auth/login", { email: viewer.email, password: PASSWORD }),
      401,
      "INVALID_CREDENTIALS",
    );
    expectError(
      await api.post(
        "/admin/staff/invitations",
        { email: viewer.email, fullName: "Again", reason: REASON },
        sa1.accessToken,
      ),
      409,
      "ALREADY_EXISTS",
    );

    const token = await api.outboxToken(viewer.email, "staff-invitation");
    const inspected = await api.post("/admin/auth/invitations/inspect", { token });
    assert.equal(inspected.body.data.email, viewer.email);
    expectError(
      await api.post("/admin/auth/invitations/accept", { token, password: "short" }),
      422,
      "VALIDATION_FAILED",
    );
    expectError(
      await api.post("/admin/auth/invitations/accept", { token, password: viewer.email }),
      422,
      "VALIDATION_FAILED",
    );
    assert.equal(
      (await api.post("/admin/auth/invitations/accept", { token, password: viewer.password })).status,
      200,
    );
    expectError(
      await api.post("/admin/auth/invitations/accept", { token, password: viewer.password }),
      400,
      "INVALID_TOKEN",
    );
    expectError(await api.post("/admin/auth/invitations/inspect", { token }), 400, "INVALID_TOKEN");
  });

  it("a Viewer signs in without MFA and is refused every protected route (403)", async () => {
    await signIn(api, viewer);
    assert.equal(viewer.secret, null, "Viewer is MFA-exempt (ADR-006 §5)");
    const session = await api.get("/admin/auth/session", viewer.accessToken);
    assert.deepEqual(session.body.data.permissions, []);
    assert.deepEqual(session.body.data.roleKeys, ["viewer"]);
    expectError(await api.get("/admin/staff", viewer.accessToken), 403, "FORBIDDEN");
    expectError(await api.get("/admin/roles", viewer.accessToken), 403, "FORBIDDEN");
    expectError(await api.get("/admin/audit-logs", viewer.accessToken), 403, "FORBIDDEN");
  });

  it("any role with grants makes MFA mandatory", async () => {
    await createRole("access_manager", [
      { permissionKey: "rbac.users.read", scopeType: "GLOBAL" },
      { permissionKey: "rbac.users.manage", scopeType: "GLOBAL" },
      { permissionKey: "rbac.roles.read", scopeType: "GLOBAL" },
      { permissionKey: "rbac.roles.assign", scopeType: "GLOBAL" },
      { permissionKey: "rbac.sessions.revoke", scopeType: "GLOBAL" },
    ]);
    await createRole("auditor", [{ permissionKey: "audit.read", scopeType: "GLOBAL" }]);
    manager.id = await invite(sa1, manager, "Access Manager", { roleIds: [roleIds.access_manager] });
    const login = await api.post("/admin/auth/login", { email: manager.email, password: manager.password });
    assert.equal(login.body.data.status, "MFA_ENROLMENT_REQUIRED");
    await signIn(api, manager);
    assert.ok(manager.secret);
  });

  it("blocks privilege escalation: Super Admin only, self-action, delegation ceiling, missing permission", async () => {
    const assign = (staffId: string, roleId: string) =>
      api.post(`/admin/staff/${staffId}/roles`, { roleId, reason: REASON }, manager.accessToken);
    expectError(await assign(viewer.id, roleIds.super_admin!), 403, "FORBIDDEN", "SUPER_ADMIN_ONLY");
    expectError(await assign(manager.id, roleIds.auditor!), 403, "FORBIDDEN", "SELF_ACTION");
    expectError(await assign(viewer.id, roleIds.auditor!), 403, "FORBIDDEN", "DELEGATION_CEILING");
    expectError(
      await api.post("/admin/roles", { key: "sneaky", name: "Sneaky", reason: REASON }, manager.accessToken),
      403,
      "FORBIDDEN",
    );
    expectError(
      await api.call("PUT", `/admin/roles/${roleIds.access_manager}/grants`, {
        token: manager.accessToken,
        body: { grants: [{ permissionKey: "audit.read", scopeType: "GLOBAL" }], reason: REASON },
      }),
      403,
      "FORBIDDEN",
    );
    expectError(
      await api.post(`/admin/staff/${sa1.id}/suspend`, { reason: REASON }, manager.accessToken),
      403,
      "FORBIDDEN",
      "SUPER_ADMIN_ONLY",
    );
    expectError(
      await api.post(
        `/admin/staff/${manager.id}/overrides`,
        { permissionKey: "audit.read", scopeType: "GLOBAL", effect: "ALLOW", reason: REASON },
        manager.accessToken,
      ),
      403,
      "FORBIDDEN",
    );
    // Super Admin's grants come from its flag and cannot be edited, even by a Super Admin.
    expectError(
      await api.call("PUT", `/admin/roles/${roleIds.super_admin}/grants`, {
        token: sa1.accessToken,
        body: { grants: [], reason: REASON },
      }),
      409,
      "CONFLICT",
    );
    // Within the ceiling it works: the Viewer role carries no grants.
    other.id = await invite(sa1, other, "Other Person");
    const allowed = await assign(other.id, roleIds.viewer!);
    assert.equal(allowed.status, 201, JSON.stringify(allowed.body));

    // Refusals by signed-in staff are audited.
    const denied = await api.get("/admin/audit-logs?action=access.denied&pageSize=100", sa1.accessToken);
    assert.equal(denied.status, 200);
    assert.ok(
      (denied.body.data as { actorStaffId: string }[]).some((entry) => entry.actorStaffId === manager.id),
    );
  });

  it("enforces department scope: lists are filtered and out-of-scope records are 404", async () => {
    for (const key of ["sales", "events"]) {
      const created = await api.post(
        "/admin/departments",
        { key, name: key, reason: REASON },
        sa1.accessToken,
      );
      assert.equal(created.status, 201, JSON.stringify(created.body));
      departmentIds[key] = created.body.data.id as string;
    }
    const moved = await api.call("PATCH", `/admin/staff/${viewer.id}`, {
      token: sa1.accessToken,
      body: { departmentId: departmentIds.sales, reason: REASON },
    });
    assert.equal(moved.status, 200, JSON.stringify(moved.body));
    await api.call("PATCH", `/admin/staff/${other.id}`, {
      token: sa1.accessToken,
      body: { departmentId: departmentIds.events, reason: REASON },
    });

    await createRole("department_reader", [{ permissionKey: "rbac.users.read", scopeType: "DEPARTMENT" }]);
    lead.id = await invite(sa1, lead, "Sales Lead", {
      roleIds: [roleIds.department_reader],
      departmentId: departmentIds.sales,
    });
    const scoped = await api.post(
      `/admin/staff/${lead.id}/scopes`,
      { scopeType: "DEPARTMENT", scopeId: departmentIds.sales, reason: REASON },
      sa1.accessToken,
    );
    assert.equal(scoped.status, 201, JSON.stringify(scoped.body));
    await signIn(api, lead);

    const list = await api.get("/admin/staff?pageSize=100", lead.accessToken);
    assert.equal(list.status, 200, JSON.stringify(list.body));
    const emails = (list.body.data as { email: string }[]).map((entry) => entry.email).sort();
    assert.deepEqual(emails, [lead.email, viewer.email].sort());
    assert.equal((await api.get(`/admin/staff/${viewer.id}`, lead.accessToken)).status, 200);
    expectError(await api.get(`/admin/staff/${other.id}`, lead.accessToken), 404, "NOT_FOUND");
    expectError(await api.get(`/admin/staff/${sa1.id}`, lead.accessToken), 404, "NOT_FOUND");
    // The manager cannot hand out a scope it does not hold either.
    expectError(
      await api.post(
        `/admin/staff/${viewer.id}/scopes`,
        { scopeType: "DEPARTMENT", scopeId: departmentIds.events, reason: REASON },
        manager.accessToken,
      ),
      403,
      "FORBIDDEN",
    );
  });

  it("an explicit DENY override beats the role grant", async () => {
    const deny = await api.post(
      `/admin/staff/${lead.id}/overrides`,
      { permissionKey: "rbac.users.read", scopeType: "GLOBAL", effect: "DENY", reason: REASON },
      sa1.accessToken,
    );
    assert.equal(deny.status, 201, JSON.stringify(deny.body));
    // The access change revoked the lead's session (ADR-006 §7).
    expectError(await api.get("/admin/auth/session", lead.accessToken), 401, "UNAUTHENTICATED");
    await signIn(api, lead);
    expectError(await api.get("/admin/staff", lead.accessToken), 403, "FORBIDDEN");
    const preview = await api.post(
      `/admin/staff/${lead.id}/permission-check`,
      { permissionKey: "rbac.users.read" },
      sa1.accessToken,
    );
    assert.equal(preview.status, 200);
    assert.equal(preview.body.data.allowed, false);
    assert.equal(preview.body.data.reason, "EXPLICIT_DENY");
  });

  it("rotates refresh tokens, replays within the grace window and revokes the session on reuse", async () => {
    const before = { access: viewer.accessToken, refresh: viewer.refreshToken };
    const rotated = await api.post("/admin/auth/refresh", { refreshToken: before.refresh });
    assert.equal(rotated.status, 200, JSON.stringify(rotated.body));
    const next = rotated.body.data as { accessToken: string; refreshToken: string };
    assert.notEqual(next.accessToken, before.access);
    expectError(await api.get("/admin/auth/session", before.access), 401, "UNAUTHENTICATED");
    assert.equal((await api.get("/admin/auth/session", next.accessToken)).status, 200);

    // A second tab presenting the same refresh token at once gets the same successor pair.
    const replay = await api.post("/admin/auth/refresh", { refreshToken: before.refresh });
    assert.equal(replay.status, 200);
    assert.equal(replay.body.data.accessToken, next.accessToken);

    // After the grace window, presenting it again is theft: the whole session is revoked.
    await prisma.client
      .$executeRaw`UPDATE staff_refresh_tokens SET rotated_at = now() - interval '1 minute' WHERE rotated_at IS NOT NULL`;
    expectError(
      await api.post("/admin/auth/refresh", { refreshToken: before.refresh }),
      401,
      "SESSION_EXPIRED",
    );
    expectError(await api.get("/admin/auth/session", next.accessToken), 401, "UNAUTHENTICATED");
    expectError(
      await api.post("/admin/auth/refresh", { refreshToken: next.refreshToken }),
      401,
      "SESSION_EXPIRED",
    );
    const audit = await api.get("/admin/audit-logs?action=auth.refresh_reuse_detected", sa1.accessToken);
    assert.equal((audit.body.data as unknown[]).length, 1);
  });

  it("parallel refreshes with one token make one successor pair and keep the session (D29)", async () => {
    await signIn(api, viewer);
    const presented = viewer.refreshToken;
    const replies = await Promise.all(
      Array.from({ length: 6 }, () => api.post("/admin/auth/refresh", { refreshToken: presented })),
    );
    for (const reply of replies) assert.equal(reply.status, 200, JSON.stringify(reply.body));
    const pairs = new Set(
      replies.map((reply) => `${reply.body.data.accessToken}|${reply.body.data.refreshToken}`),
    );
    assert.equal(pairs.size, 1, "every racer gets the same successor pair");
    const next = replies[0]!.body.data as { accessToken: string; refreshToken: string };
    assert.equal((await api.get("/admin/auth/session", next.accessToken)).status, 200);
    const live = await prisma.client.$queryRaw<{ n: bigint }[]>`
      SELECT count(*) AS n FROM staff_refresh_tokens
      WHERE session_id = ${viewer.sessionId}::uuid AND rotated_at IS NULL`;
    assert.equal(Number(live[0]!.n), 1, "exactly one unrotated refresh token");
    viewer.accessToken = next.accessToken;
    viewer.refreshToken = next.refreshToken;
  });

  it("logout, idle expiry and absolute expiry end sessions", async () => {
    await signIn(api, viewer);
    assert.equal((await api.post("/admin/auth/logout", {}, viewer.accessToken)).status, 200);
    expectError(await api.get("/admin/auth/session", viewer.accessToken), 401, "UNAUTHENTICATED");
    expectError(
      await api.post("/admin/auth/refresh", { refreshToken: viewer.refreshToken }),
      401,
      "SESSION_EXPIRED",
    );

    await signIn(api, viewer);
    await prisma.client
      .$executeRaw`UPDATE staff_sessions SET idle_expires_at = now() - interval '1 second' WHERE id = ${viewer.sessionId}::uuid`;
    expectError(await api.get("/admin/auth/session", viewer.accessToken), 401, "UNAUTHENTICATED");

    await signIn(api, viewer);
    await prisma.client
      .$executeRaw`UPDATE staff_sessions SET idle_expires_at = now() - interval '2 seconds', absolute_expires_at = now() - interval '1 second' WHERE id = ${viewer.sessionId}::uuid`;
    expectError(
      await api.post("/admin/auth/refresh", { refreshToken: viewer.refreshToken }),
      401,
      "SESSION_EXPIRED",
    );
  });

  it("staff see and revoke their own sessions; admins force sign-out with rbac.sessions.revoke", async () => {
    const first = await signIn(api, new StaffUser(viewer.email, viewer.password));
    await signIn(api, viewer);
    const mine = await api.get("/admin/me/sessions", viewer.accessToken);
    assert.equal(mine.status, 200);
    assert.ok((mine.body.data as { current: boolean }[]).some((session) => session.current));
    assert.equal((await api.post("/admin/me/sessions/revoke-others", {}, viewer.accessToken)).status, 200);
    expectError(await api.get("/admin/auth/session", first.accessToken), 401, "UNAUTHENTICATED");
    assert.equal((await api.get("/admin/auth/session", viewer.accessToken)).status, 200);

    expectError(
      await api.post(`/admin/staff/${viewer.id}/sessions/revoke`, { reason: REASON }, lead.accessToken),
      403,
      "FORBIDDEN",
    );
    const forced = await api.post(
      `/admin/staff/${viewer.id}/sessions/revoke`,
      { reason: REASON },
      manager.accessToken,
    );
    assert.equal(forced.status, 200, JSON.stringify(forced.body));
    assert.equal(forced.body.data.revoked, 1);
    expectError(await api.get("/admin/auth/session", viewer.accessToken), 401, "UNAUTHENTICATED");
  });

  it("revokes sessions on role revocation and suspension; a suspended account cannot sign in", async () => {
    await signIn(api, viewer);
    const detail = await api.get(`/admin/staff/${viewer.id}`, sa1.accessToken);
    const assignment = (detail.body.data.roles as { assignmentId: string; role: { key: string } }[]).find(
      (entry) => entry.role.key === "viewer",
    );
    assert.ok(assignment, JSON.stringify(detail.body.data));
    const revoked = await api.post(
      `/admin/staff/${viewer.id}/roles/${assignment.assignmentId}/revoke`,
      { reason: REASON },
      manager.accessToken,
    );
    assert.equal(revoked.status, 200, JSON.stringify(revoked.body));
    expectError(await api.get("/admin/auth/session", viewer.accessToken), 401, "UNAUTHENTICATED");

    await signIn(api, viewer);
    assert.equal(
      (await api.post(`/admin/staff/${viewer.id}/suspend`, { reason: REASON }, manager.accessToken)).status,
      200,
    );
    expectError(await api.get("/admin/auth/session", viewer.accessToken), 401, "UNAUTHENTICATED");
    expectError(
      await api.post("/admin/auth/login", { email: viewer.email, password: viewer.password }),
      401,
      "INVALID_CREDENTIALS",
    );
    assert.equal(
      (await api.post(`/admin/staff/${viewer.id}/reactivate`, { reason: REASON }, manager.accessToken))
        .status,
      200,
    );
    await signIn(api, viewer);
  });

  it("locks an account after five failures with the same answer as an unknown account", async () => {
    const unknown = await api.post("/admin/auth/login", {
      email: "nobody@example.test",
      password: "wrong-password-123",
    });
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const reply = await api.post("/admin/auth/login", {
        email: viewer.email,
        password: "wrong-password-123",
      });
      expectError(reply, 401, "INVALID_CREDENTIALS");
      assert.deepEqual(reply.body.error, unknown.body.error);
    }
    const locked = await api.post("/admin/auth/login", { email: viewer.email, password: viewer.password });
    expectError(locked, 401, "INVALID_CREDENTIALS");
    assert.deepEqual(locked.body.error, unknown.body.error);
    const audit = await api.get(
      `/admin/audit-logs?action=auth.account_locked&targetId=${viewer.id}`,
      sa1.accessToken,
    );
    assert.equal((audit.body.data as unknown[]).length, 1);
    await prisma.client
      .$executeRaw`UPDATE staff_accounts SET locked_until = NULL WHERE id = ${viewer.id}::uuid`;
  });

  it("resets a password by e-mail link: anti-enumeration, single use, every session revoked", async () => {
    const unknown = await api.post("/admin/auth/password/forgot", { email: "nobody@example.test" });
    const known = await api.post("/admin/auth/password/forgot", { email: viewer.email });
    assert.equal(unknown.status, 202);
    assert.deepEqual(unknown.body.data, known.body.data);
    await signIn(api, viewer);
    const token = await api.outboxToken(viewer.email, "staff-password-reset");
    viewer.password = "a-brand-new-password-2";
    assert.equal(
      (await api.post("/admin/auth/password/reset", { token, password: viewer.password })).status,
      200,
    );
    expectError(
      await api.post("/admin/auth/password/reset", { token, password: "another-password-3" }),
      400,
      "INVALID_TOKEN",
    );
    expectError(await api.get("/admin/auth/session", viewer.accessToken), 401, "UNAUTHENTICATED");
    expectError(
      await api.post("/admin/auth/login", { email: viewer.email, password: PASSWORD }),
      401,
      "INVALID_CREDENTIALS",
    );
    await signIn(api, viewer);
  });

  it("changing your own password needs the current one and ends every session", async () => {
    expectError(
      await api.post(
        "/admin/auth/password/change",
        { currentPassword: "not-the-password", newPassword: "yet-another-password-4" },
        viewer.accessToken,
      ),
      401,
      "INVALID_CREDENTIALS",
    );
    const changed = await api.post(
      "/admin/auth/password/change",
      { currentPassword: viewer.password, newPassword: "yet-another-password-4" },
      viewer.accessToken,
    );
    assert.equal(changed.status, 200, JSON.stringify(changed.body));
    viewer.password = "yet-another-password-4";
    expectError(await api.get("/admin/auth/session", viewer.accessToken), 401, "UNAUTHENTICATED");
  });

  it("MFA reset: only another Super Admin, and the account must re-enrol", async () => {
    const override = await api.post(
      `/admin/staff/${manager.id}/overrides`,
      { permissionKey: "rbac.users.mfa_reset", scopeType: "GLOBAL", effect: "ALLOW", reason: REASON },
      sa1.accessToken,
    );
    assert.equal(override.status, 201, JSON.stringify(override.body));
    await signIn(api, manager);
    expectError(
      await api.post(`/admin/staff/${lead.id}/mfa/reset`, { reason: REASON }, manager.accessToken),
      403,
      "FORBIDDEN",
      "SUPER_ADMIN_ONLY",
    );
    expectError(
      await api.post(`/admin/staff/${sa1.id}/mfa/reset`, { reason: REASON }, sa1.accessToken),
      403,
      "FORBIDDEN",
      "SELF_ACTION",
    );

    const reset = await api.post(`/admin/staff/${manager.id}/mfa/reset`, { reason: REASON }, sa1.accessToken);
    assert.equal(reset.status, 200, JSON.stringify(reset.body));
    expectError(await api.get("/admin/auth/session", manager.accessToken), 401, "UNAUTHENTICATED");
    const login = await api.post("/admin/auth/login", { email: manager.email, password: manager.password });
    assert.equal(login.body.data.status, "MFA_ENROLMENT_REQUIRED");
    await signIn(api, manager);
  });

  it("protects the last active Super Admin", async () => {
    sa2.id = await invite(sa1, sa2, "Second Admin", { roleIds: [roleIds.super_admin] });
    await signIn(api, sa2);
    assert.ok(sa2.secret, "Super Admin enrols MFA");
    // Only a Super Admin may grant Super Admin, and nobody may remove their own.
    const detail = await api.get(`/admin/staff/${sa2.id}`, sa2.accessToken);
    const own = (detail.body.data.roles as { assignmentId: string; role: { key: string } }[]).find(
      (entry) => entry.role.key === "super_admin",
    )!;
    expectError(
      await api.post(
        `/admin/staff/${sa2.id}/roles/${own.assignmentId}/revoke`,
        { reason: REASON },
        sa2.accessToken,
      ),
      403,
      "FORBIDDEN",
      "SELF_ACTION",
    );

    // With two, one may suspend the other …
    assert.equal(
      (await api.post(`/admin/staff/${sa1.id}/suspend`, { reason: REASON }, sa2.accessToken)).status,
      200,
    );
    // … but the remaining one is protected at the service layer, under row locks.
    const staffAdmin = running.app.get(StaffAdminService, { strict: false });
    await assert.rejects(
      prisma.client.$transaction((tx) => staffAdmin.assertNotLastSuperAdmin(tx, sa2.id)),
      (error: { code?: string; details?: { code?: string }[] }) =>
        error.code === "CONFLICT" && error.details?.[0]?.code === "LAST_SUPER_ADMIN",
    );
    assert.equal(
      (await api.post(`/admin/staff/${sa1.id}/reactivate`, { reason: REASON }, sa2.accessToken)).status,
      200,
    );
    await prisma.client.$transaction((tx) => staffAdmin.assertNotLastSuperAdmin(tx, sa2.id));
  });

  it("keeps an append-only audit trail with redacted secrets", async () => {
    const rows = await prisma.client.adminAuditLog.findMany();
    assert.ok(rows.length > 50);
    const serialised = JSON.stringify(rows, (_key, value) =>
      typeof value === "bigint" ? value.toString() : value,
    );
    assert.ok(!serialised.includes(PASSWORD));
    assert.ok(!/lps[aripc]_[A-Za-z0-9_-]{43}/.test(serialised), "no token in the audit log");
    await assert.rejects(prisma.client.$executeRaw`UPDATE admin_audit_logs SET action = 'tampered'`);
    await assert.rejects(prisma.client.$executeRaw`DELETE FROM admin_audit_logs`);
    // No secret material at rest in plain text.
    const sessions = await prisma.client.staffSession.findMany({ select: { accessTokenHash: true } });
    assert.ok(sessions.every((session) => /^[0-9a-f]{64}$/.test(session.accessTokenHash)));
    const factor = await prisma.client.staffMfaFactor.findUniqueOrThrow({ where: { staffId: sa1.id } });
    assert.ok(!factor.secretCipher.includes(sa1.secret!));
  });

  it("throttles sign-in attempts per client IP (429)", async () => {
    const ip = freshIp();
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const reply = await api.call("POST", "/admin/auth/login", {
        ip,
        body: { email: "nobody@example.test", password: "whatever-password" },
      });
      assert.equal(reply.status, 401);
    }
    expectError(
      await api.call("POST", "/admin/auth/login", {
        ip,
        body: { email: "nobody@example.test", password: "whatever-password" },
      }),
      429,
      "RATE_LIMITED",
    );
    // Another client is unaffected.
    assert.equal(
      (await api.post("/admin/auth/login", { email: "nobody@example.test", password: "whatever-password" }))
        .status,
      401,
    );
  });
});

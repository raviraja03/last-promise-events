import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";

import { createFirstSuperAdmin } from "../src/cli/super-admin.js";
import { PrismaService } from "../src/infrastructure/prisma/index.js";
import { assertStageMove, proposalTotals, sniffAttachment } from "../src/modules/crm/index.js";
import { PERMISSION_KEYS } from "../src/modules/rbac/index.js";
import { type RunningApp, startApp } from "./helpers.js";
import { startTestDatabase, type TestDatabase } from "./support/database.js";
import { pngBytes, SVG_BYTES } from "./support/images.js";
import { freshIp, type Reply, signIn, StaffApi, StaffUser } from "./support/staff-api.js";

/**
 * Phase 6: enquiries, CRM and managed-event operations against the real API, real migrations and an
 * in-memory PostgreSQL. Scenarios run in order and share state. Covers website-enquiry compatibility,
 * assignment, status transitions, ownership and data access (ASSIGNED_LEAD / OWNED_RECORD), activity
 * logs, duplicate handling and merging, proposals, operations and validation.
 */

const PASSWORD = "a-long-test-password-1";
const REASON = "CRM test scenario setup";
const DAY = 86_400_000;
const PDF_BYTES = Buffer.from(
  "%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << >>\n%%EOF\n",
  "latin1",
);

const sa = new StaffUser("sa@example.test", PASSWORD);
const manager = new StaffUser("sales-manager@example.test", PASSWORD);
const exec1 = new StaffUser("exec-one@example.test", PASSWORD);
const exec2 = new StaffUser("exec-two@example.test", PASSWORD);
const eventManager = new StaffUser("event-manager@example.test", PASSWORD);
const crew = new StaffUser("crew@example.test", PASSWORD);

const ids: Record<string, string> = {};
let database: TestDatabase;
let running: RunningApp;
let api: StaffApi;
let prisma: PrismaService;
let storageDir: string;

const iso = (offsetMs: number) => new Date(Date.now() + offsetMs).toISOString();
const dateOnly = (offsetMs: number) => iso(offsetMs).slice(0, 10);

function expectError(reply: Reply, status: number, code: string, detail?: string): void {
  assert.equal(reply.status, status, JSON.stringify(reply.body));
  assert.equal(reply.body.success, false);
  assert.equal(reply.body.error.code, code);
  if (detail) {
    const details = reply.body.error.details as { path?: string; code?: string }[];
    assert.ok(
      details.some((entry) => entry.code === detail || entry.path === detail),
      `expected ${detail}: ${JSON.stringify(reply.body.error)}`,
    );
  }
}

function expectOk(reply: Reply, status = 200): Record<string, any> {
  assert.equal(reply.status, status, JSON.stringify(reply.body));
  return reply.body.data as Record<string, any>;
}

const patch = (path: string, body: unknown, token: string) => api.call("PATCH", path, { body, token });
const put = (path: string, body: unknown, token: string) => api.call("PUT", path, { body, token });
const del = (path: string, token: string) => api.call("DELETE", path, { token });

async function upload(token: string, query: string, bytes: Buffer, type: string): Promise<Reply> {
  const response = await fetch(`${api.baseUrl}/api/v1/admin/crm/attachments${query}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": type, "X-Forwarded-For": freshIp() },
    body: new Uint8Array(bytes),
  });
  const text = await response.text();
  return { status: response.status, body: text ? (JSON.parse(text) as Record<string, any>) : {} };
}

async function createRole(key: string, grants: [string, string][]) {
  const created = expectOk(
    await api.post("/admin/roles", { key, name: key.replace(/_/g, " "), reason: REASON }, sa.accessToken),
    201,
  );
  expectOk(
    await put(
      `/admin/roles/${created.id}/grants`,
      { grants: grants.map(([permissionKey, scopeType]) => ({ permissionKey, scopeType })), reason: REASON },
      sa.accessToken,
    ),
  );
  ids[`role:${key}`] = created.id as string;
}

async function onboard(user: StaffUser, fullName: string, roleKey: string) {
  const reply = await api.post(
    "/admin/staff/invitations",
    { email: user.email, fullName, reason: REASON, roleIds: [ids[`role:${roleKey}`]] },
    sa.accessToken,
  );
  expectOk(reply, 201);
  const token = await api.outboxToken(user.email, "staff-invitation");
  expectOk(await api.post("/admin/auth/invitations/accept", { token, password: user.password }));
  await signIn(api, user);
}

/** A website enquiry, inserted the way the public form (src/app/api/enquiries/route.ts) stores it. */
async function websiteEnquiry(name: string, email: string, phone: string) {
  const row = await prisma.client.eventEnquiry.create({
    data: {
      enquiryReference: `LPE-2026-${Math.random().toString(16).slice(2, 12).toUpperCase().padEnd(10, "0")}`,
      idempotencyKeyHash: Math.random().toString(16).slice(2).padEnd(64, "a").slice(0, 64),
      customerName: name,
      customerEmail: email,
      customerPhone: phone,
      preferredContactMethod: "phone",
      serviceCategory: "weddings",
      eventType: "Wedding reception",
      eventDate: new Date(Date.now() + 120 * DAY),
      eventCity: "Jaipur",
      expectedGuests: 300,
      estimatedBudget: "25-50-lakh",
      venueStatus: "not-booked",
      consentToContact: true,
    },
  });
  return row.id;
}

describe("enquiries, CRM and event operations (Phase 6)", () => {
  before(async () => {
    database = await startTestDatabase();
    storageDir = mkdtempSync(join(tmpdir(), "lp-crm-test-"));
    running = await startApp({
      probes: false,
      env: {
        DATABASE_URL: database.url,
        DATABASE_POOL_MAX: database.poolMax,
        TRUST_PROXY: "loopback",
        RATE_LIMIT_MAX: "10000",
        STAFF_AUTH_SECRET: "test-only-staff-auth-secret-0123456789abcdef",
        STAFF_MFA_ENCRYPTION_KEY: Buffer.alloc(32, 6).toString("base64"),
        MEDIA_LOCAL_DIR: storageDir,
        MEDIA_MAX_BYTES: String(64 * 1024),
      },
    });
    api = new StaffApi(running.baseUrl);
    prisma = running.app.get(PrismaService);
    await createFirstSuperAdmin(prisma.client, {
      email: sa.email,
      fullName: "Super Admin",
      password: sa.password,
    });
    await signIn(api, sa);
  });

  after(async () => {
    await running?.close();
    await database?.stop();
    if (storageDir) rmSync(storageDir, { recursive: true, force: true });
  });

  it("registers the Phase 6 permissions with record scopes; the role templates still grant nothing (D9)", async () => {
    for (const key of [
      "enquiries.read",
      "enquiries.manage",
      "enquiries.assign",
      "leads.read",
      "leads.create",
      "leads.update",
      "leads.assign",
      "customers.read",
      "customers.manage",
      "crm.tasks.manage",
      "proposals.read",
      "proposals.manage",
      "proposals.send",
      "operations.read",
      "operations.manage",
      "operations.incidents.report",
    ]) {
      assert.ok(PERMISSION_KEYS.includes(key), key);
    }
    assert.equal(await prisma.client.rbacPermission.count(), PERMISSION_KEYS.length);
    assert.equal(await prisma.client.rbacRolePermission.count(), 0);
    const leadsRead = await prisma.client.rbacPermission.findUniqueOrThrow({ where: { key: "leads.read" } });
    assert.equal(leadsRead.key, "leads.read");
  });

  it("keeps pure rules exact: tax rounding, stage moves and attachment sniffing", () => {
    // 2 × ₹50,000.00 at 18% and 1 × ₹999.99 at 5% (₹49.9995 rounds half up to ₹50.00).
    const totals = proposalTotals([
      { quantity: 2, unitPriceMinor: 5_000_000n, taxRateBp: 1800 },
      { quantity: 1, unitPriceMinor: 99_999n, taxRateBp: 500 },
    ]);
    assert.deepEqual(totals, { subtotalMinor: 10_099_999n, taxMinor: 1_805_000n, totalMinor: 11_904_999n });
    assert.throws(() => assertStageMove("WON", "NEGOTIATION", null));
    assert.throws(() => assertStageMove("QUALIFIED", "LOST", null));
    assert.throws(() => assertStageMove("LOST", "WON", "changed mind"));
    assert.doesNotThrow(() => assertStageMove("PROPOSAL", "QUALIFIED", null));
    assert.equal(sniffAttachment(PDF_BYTES)?.mimeType, "application/pdf");
    assert.equal(sniffAttachment(Buffer.from("%PDF-1.4 truncated", "latin1")), null);
    assert.equal(sniffAttachment(SVG_BYTES), null);
    assert.equal(sniffAttachment(pngBytes(10, 10))?.mimeType, "image/png");
  });

  it("sets up sales and operations roles at record scopes", async () => {
    await createRole("t_sales_manager", [
      ["enquiries.read", "GLOBAL"],
      ["enquiries.manage", "GLOBAL"],
      ["enquiries.assign", "GLOBAL"],
      ["leads.read", "GLOBAL"],
      ["leads.create", "GLOBAL"],
      ["leads.update", "GLOBAL"],
      ["leads.assign", "GLOBAL"],
      ["customers.read", "GLOBAL"],
      ["customers.manage", "GLOBAL"],
      ["crm.tasks.manage", "GLOBAL"],
      ["proposals.read", "GLOBAL"],
      ["proposals.manage", "GLOBAL"],
      ["proposals.send", "GLOBAL"],
    ]);
    await createRole("t_sales_exec", [
      ["enquiries.read", "ASSIGNED_LEAD"],
      ["enquiries.manage", "ASSIGNED_LEAD"],
      ["leads.read", "ASSIGNED_LEAD"],
      ["leads.create", "GLOBAL"],
      ["leads.update", "ASSIGNED_LEAD"],
      ["customers.read", "ASSIGNED_LEAD"],
      ["customers.manage", "ASSIGNED_LEAD"],
      ["crm.tasks.manage", "OWNED_RECORD"],
      ["proposals.read", "ASSIGNED_LEAD"],
      ["proposals.manage", "ASSIGNED_LEAD"],
      ["proposals.send", "ASSIGNED_LEAD"],
    ]);
    await createRole("t_event_mgr", [
      ["operations.read", "OWNED_RECORD"],
      ["operations.manage", "OWNED_RECORD"],
      ["operations.incidents.report", "OWNED_RECORD"],
    ]);
    await createRole("t_crew", [
      ["operations.read", "OWNED_RECORD"],
      ["operations.incidents.report", "OWNED_RECORD"],
    ]);
    await onboard(manager, "Meera Manager", "t_sales_manager");
    await onboard(exec1, "Esha Exec", "t_sales_exec");
    await onboard(exec2, "Eli Exec", "t_sales_exec");
    await onboard(eventManager, "Omar Ops", "t_event_mgr");
    await onboard(crew, "Cara Crew", "t_crew");
  });

  it("lists website enquiries as intake (source WEBSITE, unassigned) without changing them", async () => {
    ids.webEnquiry = await websiteEnquiry("Asha Rao", "Asha.Rao@example.test", "+919812345678");
    const list = await api.get("/admin/enquiries", manager.accessToken);
    const item = (expectOk(list) as unknown as Record<string, any>[]).find(
      (entry) => entry.id === ids.webEnquiry,
    );
    assert.ok(item);
    assert.equal(item.source, "WEBSITE");
    assert.equal(item.assignee, null);
    assert.equal(item.status, "NEW");
    assert.equal(item.version, 1);
    // Reading creates no CRM row: the website's data is untouched until staff act.
    assert.equal(await prisma.client.enquiryCrm.count(), 0);
    const dashboard = expectOk(await api.get("/admin/enquiries/dashboard", manager.accessToken));
    assert.equal(dashboard.byStatus.NEW, 1);
    assert.equal(dashboard.bySource.WEBSITE, 1);
    assert.equal(dashboard.unassignedOpen, 1);
    // An executive sees only what is assigned to them: nothing yet.
    assert.equal(
      (expectOk(await api.get("/admin/enquiries", exec1.accessToken)) as unknown as unknown[]).length,
      0,
    );
    expectError(await api.get(`/admin/enquiries/${ids.webEnquiry}`, exec1.accessToken), 404, "NOT_FOUND");
  });

  it("records staff-taken enquiries in the website's table, satisfying all of its rules", async () => {
    const valid = {
      customerName: "Vikram Shah",
      customerEmail: "Vikram@Example.test",
      customerPhone: "98765 43210",
      preferredContactMethod: "whatsapp",
      serviceCategory: "corporate-events",
      eventType: "Annual offsite",
      eventCity: "Udaipur",
      venueStatus: "undecided",
      consentToContact: true,
      source: "PHONE",
      sourceDetail: "Called the office line",
    };
    expectError(
      await api.post("/admin/enquiries", { ...valid, consentToContact: false }, exec1.accessToken),
      422,
      "VALIDATION_FAILED",
      "consentToContact",
    );
    expectError(
      await api.post("/admin/enquiries", { ...valid, source: "WEBSITE" }, exec1.accessToken),
      422,
      "VALIDATION_FAILED",
      "source",
    );
    expectError(
      await api.post("/admin/enquiries", { ...valid, customerPhone: "12345678" }, exec1.accessToken),
      422,
      "VALIDATION_FAILED",
      "customerPhone",
    );
    expectError(
      await api.post("/admin/enquiries", { ...valid, serviceCategory: "concerts" }, exec1.accessToken),
      422,
      "VALIDATION_FAILED",
      "serviceCategory",
    );
    // Without enquiries.assign the creator is the assignee, whatever they asked for.
    const created = expectOk(
      await api.post("/admin/enquiries", { ...valid, assigneeId: null }, exec1.accessToken),
      201,
    );
    assert.match(created.reference, /^LPE-\d{4}-[0-9A-F]{10}$/);
    assert.equal(created.source, "PHONE");
    assert.equal(created.assignee.id, exec1.id);
    assert.equal(created.customerPhone, "+919876543210");
    assert.equal(created.customerEmail, "vikram@example.test");
    ids.phoneEnquiry = created.id;
    const row = await prisma.client.eventEnquiry.findUniqueOrThrow({ where: { id: created.id } });
    assert.equal(row.status, "NEW");
    assert.equal(row.consentToContact, true);
    assert.equal(row.idempotencyKeyHash.length, 64);
    // Executive 2 cannot see executive 1's enquiry.
    expectError(await api.get(`/admin/enquiries/${created.id}`, exec2.accessToken), 404, "NOT_FOUND");
  });

  it("assigns enquiries: only with enquiries.assign, to active staff, version-checked", async () => {
    expectError(
      await api.post(
        `/admin/enquiries/${ids.webEnquiry}/assign`,
        { assigneeId: exec1.id, version: 1 },
        exec1.accessToken,
      ),
      403,
      "FORBIDDEN",
    );
    expectError(
      await api.post(
        `/admin/enquiries/${ids.webEnquiry}/assign`,
        { assigneeId: "00000000-0000-4000-8000-000000000000", version: 1 },
        manager.accessToken,
      ),
      422,
      "VALIDATION_FAILED",
      "assigneeId",
    );
    const assigned = expectOk(
      await api.post(
        `/admin/enquiries/${ids.webEnquiry}/assign`,
        { assigneeId: exec1.id, version: 1 },
        manager.accessToken,
      ),
    );
    assert.equal(assigned.assignee.id, exec1.id);
    assert.equal(assigned.version, 2);
    expectError(
      await api.post(
        `/admin/enquiries/${ids.webEnquiry}/assign`,
        { assigneeId: exec2.id, version: 1 },
        manager.accessToken,
      ),
      409,
      "CONFLICT",
      "STALE_VERSION",
    );
    const mine = expectOk(await api.get("/admin/enquiries?assignee=me", exec1.accessToken)) as unknown as {
      id: string;
    }[];
    assert.deepEqual(mine.map((entry) => entry.id).sort(), [ids.webEnquiry, ids.phoneEnquiry].sort());
    assert.equal(
      (expectOk(await api.get("/admin/enquiries", exec2.accessToken)) as unknown as unknown[]).length,
      0,
    );
    const triaged = expectOk(
      await patch(
        `/admin/enquiries/${ids.webEnquiry}`,
        { priority: "HIGH", sourceDetail: "Instagram ad", version: 2 },
        exec1.accessToken,
      ),
    );
    assert.equal(triaged.priority, "HIGH");
    assert.equal(triaged.source, "WEBSITE");
    assert.equal(triaged.sourceDetail, "Instagram ad");
  });

  it("moves enquiry statuses by the rules and writes the website's legacy activity trail", async () => {
    const path = `/admin/enquiries/${ids.webEnquiry}/status`;
    expectError(
      await api.post(path, { status: "CONFIRMED", fromStatus: "NEW" }, exec1.accessToken),
      409,
      "INVALID_TRANSITION",
    );
    expectError(
      await api.post(path, { status: "LOST", fromStatus: "NEW" }, exec1.accessToken),
      422,
      "VALIDATION_FAILED",
      "reason",
    );
    const contacted = expectOk(
      await api.post(path, { status: "CONTACTED", fromStatus: "NEW" }, exec1.accessToken),
    );
    assert.equal(contacted.status, "CONTACTED");
    assert.deepEqual(contacted.allowedStatuses, ["QUALIFIED", "LOST", "ARCHIVED"]);
    // The status the caller saw is stale now (e.g. the legacy admin changed it): refused.
    expectError(
      await api.post(path, { status: "QUALIFIED", fromStatus: "NEW" }, exec1.accessToken),
      409,
      "CONFLICT",
      "STALE_VERSION",
    );
    expectError(
      await api.post(path, { status: "QUALIFIED", fromStatus: "CONTACTED" }, exec2.accessToken),
      404,
      "NOT_FOUND",
    );
    const trail = await prisma.client.enquiryActivity.findMany({ where: { enquiryId: ids.webEnquiry } });
    assert.equal(trail.length, 1);
    assert.equal(trail[0]!.previousStatus, "NEW");
    assert.equal(trail[0]!.newStatus, "CONTACTED");
    assert.equal(trail[0]!.changedBy, exec1.email);

    // Lose and reopen the phone enquiry: reasons are required and kept.
    const phonePath = `/admin/enquiries/${ids.phoneEnquiry}/status`;
    const lost = expectOk(
      await api.post(
        phonePath,
        { status: "LOST", fromStatus: "NEW", reason: "Chose another planner" },
        exec1.accessToken,
      ),
    );
    assert.equal(lost.closedReason, "Chose another planner");
    const reopened = expectOk(
      await api.post(
        phonePath,
        { status: "NEW", fromStatus: "LOST", reason: "Called back" },
        exec1.accessToken,
      ),
    );
    assert.equal(reopened.closedReason, null);
  });

  it("schedules follow-ups, keeps notes and private files, all limited to who may see the enquiry", async () => {
    const tomorrow = iso(DAY);
    expectError(
      await api.post(
        "/admin/crm/follow-ups",
        {
          subjectType: "enquiry",
          subjectId: ids.webEnquiry,
          title: "Call back",
          dueAt: tomorrow,
          assigneeId: exec2.id,
        },
        exec1.accessToken,
      ),
      403,
      "FORBIDDEN",
      "assigneeId",
    );
    expectError(
      await api.post(
        "/admin/crm/follow-ups",
        { subjectType: "enquiry", subjectId: ids.webEnquiry, title: "Call back", dueAt: iso(-3 * DAY) },
        exec1.accessToken,
      ),
      422,
      "VALIDATION_FAILED",
      "dueAt",
    );
    const followUp = expectOk(
      await api.post(
        "/admin/crm/follow-ups",
        {
          subjectType: "enquiry",
          subjectId: ids.webEnquiry,
          title: "Call back about dates",
          dueAt: tomorrow,
        },
        exec1.accessToken,
      ),
      201,
    );
    assert.equal(followUp.assignee.id, exec1.id);
    assert.match(followUp.subjectLabel, /Asha Rao/);
    ids.followUp = followUp.id;
    expectError(
      await api.post(
        "/admin/crm/follow-ups",
        { subjectType: "enquiry", subjectId: ids.webEnquiry, title: "Sneak", dueAt: tomorrow },
        exec2.accessToken,
      ),
      404,
      "NOT_FOUND",
    );
    // The calendar: an executive sees their own; the manager sees everyone's.
    const own = expectOk(
      await api.get("/admin/crm/follow-ups?status=OPEN", exec1.accessToken),
    ) as unknown as { id: string }[];
    assert.deepEqual(
      own.map((entry) => entry.id),
      [ids.followUp],
    );
    assert.equal(
      (expectOk(await api.get("/admin/crm/follow-ups", exec2.accessToken)) as unknown as unknown[]).length,
      0,
    );
    assert.equal(
      (expectOk(await api.get("/admin/crm/follow-ups", manager.accessToken)) as unknown as unknown[]).length,
      1,
    );
    expectError(
      await api.post(
        `/admin/crm/follow-ups/${ids.followUp}/complete`,
        { outcome: "Done", version: 1 },
        exec2.accessToken,
      ),
      404,
      "NOT_FOUND",
    );
    const done = expectOk(
      await api.post(
        `/admin/crm/follow-ups/${ids.followUp}/complete`,
        { outcome: "Spoke to Asha; sending options", version: 1 },
        exec1.accessToken,
      ),
    );
    assert.equal(done.status, "DONE");
    expectError(
      await api.post(
        `/admin/crm/follow-ups/${ids.followUp}/cancel`,
        { reason: "Not needed now", version: 2 },
        exec1.accessToken,
      ),
      409,
      "INVALID_TRANSITION",
    );

    const notes = expectOk(
      await api.post(
        "/admin/crm/notes",
        { subjectType: "enquiry", subjectId: ids.webEnquiry, body: "Prefers evening calls." },
        exec1.accessToken,
      ),
      201,
    ) as unknown as { body: string; author: { id: string } }[];
    assert.equal(notes[0]!.body, "Prefers evening calls.");
    assert.equal(notes[0]!.author.id, exec1.id);
    expectError(
      await api.get(`/admin/crm/notes?subjectType=enquiry&subjectId=${ids.webEnquiry}`, exec2.accessToken),
      404,
      "NOT_FOUND",
    );
    expectError(
      await api.get(`/admin/crm/notes?subjectType=enquiry&subjectId=${ids.webEnquiry}`, crew.accessToken),
      403,
      "FORBIDDEN",
    );

    const query = `?subjectType=enquiry&subjectId=${ids.webEnquiry}&fileName=brief.pdf`;
    expectError(
      await upload(exec1.accessToken, query, SVG_BYTES, "application/octet-stream"),
      422,
      "VALIDATION_FAILED",
      "file",
    );
    expectError(
      await upload(exec1.accessToken, query, Buffer.from("plain text"), "text/plain"),
      415,
      "UNSUPPORTED_MEDIA_TYPE",
    );
    expectError(await upload(exec2.accessToken, query, PDF_BYTES, "application/pdf"), 404, "NOT_FOUND");
    const file = expectOk(await upload(exec1.accessToken, query, PDF_BYTES, "application/pdf"), 201);
    assert.equal(file.mimeType, "application/pdf");
    assert.equal(file.originalName, "brief.pdf");
    ids.attachment = file.id;
    const download = await fetch(`${api.baseUrl}/api/v1/admin/crm/attachments/${file.id}/file`, {
      headers: { Authorization: `Bearer ${exec1.accessToken}`, "X-Forwarded-For": freshIp() },
    });
    assert.equal(download.status, 200);
    assert.equal(download.headers.get("content-type"), "application/pdf");
    assert.match(download.headers.get("content-disposition") ?? "", /^attachment; filename="brief.pdf"/);
    assert.equal(download.headers.get("x-content-type-options"), "nosniff");
    assert.equal(Buffer.from(await download.arrayBuffer()).equals(PDF_BYTES), true);
    const denied = await fetch(`${api.baseUrl}/api/v1/admin/crm/attachments/${file.id}/file`, {
      headers: { Authorization: `Bearer ${exec2.accessToken}`, "X-Forwarded-For": freshIp() },
    });
    assert.equal(denied.status, 404);
  });

  it("converts an enquiry to a lead, refusing a likely duplicate customer until confirmed", async () => {
    // The manager already has a profile for Asha (e-mail differs only in case; phone without +91).
    const original = expectOk(
      await api.post(
        "/admin/customers",
        { fullName: "Asha Rao", email: "asha.rao@EXAMPLE.test", phone: "9812345678", city: "Jaipur" },
        manager.accessToken,
      ),
      201,
    );
    ids.customerOriginal = original.id;
    assert.equal(original.phone, "+919812345678");
    expectError(
      await api.post("/admin/customers", { fullName: "Asha R", phone: "+919812345678" }, manager.accessToken),
      409,
      "CONFLICT",
      "POSSIBLE_DUPLICATE",
    );
    expectError(
      await api.post("/admin/customers", { fullName: "Nobody" }, manager.accessToken),
      422,
      "VALIDATION_FAILED",
      "email",
    );
    const dupes = expectOk(
      await api.get("/admin/customers/duplicates?email=ASHA.RAO@example.test", manager.accessToken),
    );
    assert.deepEqual(
      dupes.matches.map((entry: { id: string }) => entry.id),
      [ids.customerOriginal],
    );
    assert.deepEqual(dupes.matches[0].matchedOn, ["email"]);

    // The executive cannot see the manager's profile: told only that a hidden match exists.
    const convertPath = `/admin/enquiries/${ids.webEnquiry}/convert`;
    expectError(
      await api.post(convertPath, { version: 3 }, exec1.accessToken),
      409,
      "CONFLICT",
      "POSSIBLE_DUPLICATE_HIDDEN",
    );
    expectError(
      await api.post(convertPath, { version: 3, customerId: ids.customerOriginal }, exec1.accessToken),
      422,
      "VALIDATION_FAILED",
      "customerId",
    );
    const converted = expectOk(
      await api.post(convertPath, { version: 3, allowDuplicate: true }, exec1.accessToken),
    );
    ids.lead = converted.leadId;
    assert.equal(converted.enquiry.status, "QUALIFIED");
    assert.equal(converted.enquiry.leadId, ids.lead);
    assert.equal(converted.enquiry.convertible, false);
    assert.deepEqual(converted.enquiry.allowedStatuses, ["ARCHIVED"]);
    expectError(await api.post(convertPath, { version: 4 }, exec1.accessToken), 409, "INVALID_TRANSITION");
    // After conversion the enquiry's status follows the lead.
    expectError(
      await api.post(
        `/admin/enquiries/${ids.webEnquiry}/status`,
        { status: "LOST", fromStatus: "QUALIFIED", reason: "Went quiet" },
        exec1.accessToken,
      ),
      409,
      "INVALID_TRANSITION",
      "FOLLOWS_LEAD",
    );

    const lead = expectOk(await api.get(`/admin/leads/${ids.lead}`, exec1.accessToken));
    assert.equal(lead.stage, "QUALIFIED");
    assert.equal(lead.assignee.id, exec1.id);
    assert.equal(lead.enquiryId, ids.webEnquiry);
    assert.equal(lead.source, "WEBSITE");
    assert.equal(lead.city, "Jaipur");
    assert.equal(lead.guestCount, 300);
    ids.customerDuplicate = lead.customer.id;
    assert.notEqual(ids.customerDuplicate, ids.customerOriginal);
    assert.deepEqual(
      lead.stageHistory.map((entry: { toStage: string }) => entry.toStage),
      ["QUALIFIED"],
    );
  });

  it("limits leads and customers to the executive's assigned records", async () => {
    expectError(await api.get(`/admin/leads/${ids.lead}`, exec2.accessToken), 404, "NOT_FOUND");
    assert.equal(
      (expectOk(await api.get("/admin/leads", exec2.accessToken)) as unknown as unknown[]).length,
      0,
    );
    const board = expectOk(await api.get("/admin/leads/board", exec1.accessToken));
    const qualified = board.columns.find((column: { stage: string }) => column.stage === "QUALIFIED");
    assert.equal(qualified.count, 1);
    // The customer is visible to the executive through the assigned lead, not otherwise.
    expectOk(await api.get(`/admin/customers/${ids.customerDuplicate}`, exec1.accessToken));
    expectError(
      await api.get(`/admin/customers/${ids.customerDuplicate}`, exec2.accessToken),
      404,
      "NOT_FOUND",
    );
    expectError(
      await api.get(`/admin/customers/${ids.customerOriginal}`, exec1.accessToken),
      404,
      "NOT_FOUND",
    );
    const visible = expectOk(await api.get("/admin/customers", exec1.accessToken)) as unknown as {
      id: string;
    }[];
    assert.deepEqual(
      visible.map((entry) => entry.id),
      [ids.customerDuplicate],
    );
    // Executives cannot reassign leads (no leads.assign).
    expectError(
      await api.post(
        `/admin/leads/${ids.lead}/assign`,
        { assigneeId: exec2.id, version: 1 },
        exec1.accessToken,
      ),
      403,
      "FORBIDDEN",
    );
    // Interactions: logged against the customer, optionally about one of its leads.
    const logged = expectOk(
      await api.post(
        `/admin/customers/${ids.customerDuplicate}/interactions`,
        {
          kind: "CALL",
          direction: "OUTBOUND",
          summary: "Discussed menu options",
          occurredAt: iso(-3_600_000),
          leadId: ids.lead,
        },
        exec1.accessToken,
      ),
      201,
    );
    assert.equal(logged.interactions.length, 1);
    expectError(
      await api.post(
        `/admin/customers/${ids.customerDuplicate}/interactions`,
        { kind: "CALL", direction: "OUTBOUND", summary: "Future call", occurredAt: iso(DAY) },
        exec1.accessToken,
      ),
      422,
      "VALIDATION_FAILED",
      "occurredAt",
    );
  });

  it("records requirements and moves the pipeline by its rules", async () => {
    const requirement = expectOk(
      await api.post(
        `/admin/leads/${ids.lead}/requirements`,
        { category: "CATERING", description: "Vegetarian buffet", quantity: 300 },
        exec1.accessToken,
      ),
      201,
    );
    assert.equal(requirement.requirements.length, 1);
    expectError(
      await api.post(
        `/admin/leads/${ids.lead}/requirements`,
        { category: "FIREWORKS", description: "Big ones" },
        exec1.accessToken,
      ),
      422,
      "VALIDATION_FAILED",
      "category",
    );
    const version = requirement.version as number;
    expectError(
      await api.post(`/admin/leads/${ids.lead}/stage`, { stage: "LOST", version }, exec1.accessToken),
      422,
      "VALIDATION_FAILED",
      "reason",
    );
    expectError(
      await api.post(`/admin/leads/${ids.lead}/stage`, { stage: "QUALIFIED", version }, exec1.accessToken),
      409,
      "INVALID_TRANSITION",
    );
    expectError(
      await api.post(
        `/admin/leads/${ids.lead}/stage`,
        { stage: "CONTACTED", version: version + 5 },
        exec1.accessToken,
      ),
      409,
      "CONFLICT",
      "STALE_VERSION",
    );
    const back = expectOk(
      await api.post(`/admin/leads/${ids.lead}/stage`, { stage: "CONTACTED", version }, exec1.accessToken),
    );
    assert.equal(back.stage, "CONTACTED");
    ids.leadVersion = String(back.version);
  });

  it("drafts, prices, sends, revises and settles proposals; sending moves the lead and the enquiry", async () => {
    expectError(
      await api.post(`/admin/leads/${ids.lead}/proposals`, { title: "Reception package" }, exec2.accessToken),
      404,
      "NOT_FOUND",
    );
    const draft = expectOk(
      await api.post(`/admin/leads/${ids.lead}/proposals`, { title: "Reception package" }, exec1.accessToken),
      201,
    );
    assert.equal(draft.number, 1);
    assert.equal(draft.status, "DRAFT");
    ids.proposal = draft.id;
    const path = `/admin/proposals/${ids.proposal}`;
    expectError(
      await api.post(`${path}/send`, { version: 1 }, exec1.accessToken),
      422,
      "VALIDATION_FAILED",
      "items",
    );
    expectError(
      await put(
        `${path}/items`,
        {
          version: 1,
          items: [{ description: "Decor", quantity: 1, unitPriceMinor: 100, taxRateBp: 10_001 }],
        },
        exec1.accessToken,
      ),
      422,
      "VALIDATION_FAILED",
    );
    const priced = expectOk(
      await put(
        `${path}/items`,
        {
          version: 1,
          items: [
            { description: "Buffet per plate", quantity: 2, unitPriceMinor: 5_000_000, taxRateBp: 1800 },
            { description: "Welcome kit", quantity: 1, unitPriceMinor: 99_999, taxRateBp: 500 },
          ],
        },
        exec1.accessToken,
      ),
    );
    assert.equal(priced.subtotalMinor, 10_099_999);
    assert.equal(priced.taxMinor, 1_805_000);
    assert.equal(priced.totalMinor, 11_904_999);
    expectError(
      await api.post(`${path}/send`, { version: 2 }, exec1.accessToken),
      422,
      "VALIDATION_FAILED",
      "validUntil",
    );
    expectError(
      await patch(path, { validUntil: dateOnly(-2 * DAY), version: 2 }, exec1.accessToken).then(
        async (reply) => {
          expectOk(reply);
          return api.post(`${path}/send`, { version: 3 }, exec1.accessToken);
        },
      ),
      422,
      "VALIDATION_FAILED",
      "validUntil",
    );
    expectOk(await patch(path, { validUntil: dateOnly(30 * DAY), version: 3 }, exec1.accessToken));
    const sent = expectOk(await api.post(`${path}/send`, { version: 4 }, exec1.accessToken));
    assert.equal(sent.status, "SENT");
    assert.equal(sent.revisions.length, 1);
    assert.equal(sent.revisions[0].totalMinor, 11_904_999);
    assert.equal(sent.lead.stage, "PROPOSAL");
    expectError(
      await patch(path, { title: "Changed after sending", version: 5 }, exec1.accessToken),
      409,
      "INVALID_TRANSITION",
    );

    // The website's enquiry now reads PROPOSAL_SENT, with a legacy trail row by the executive.
    const enquiry = await prisma.client.eventEnquiry.findUniqueOrThrow({ where: { id: ids.webEnquiry } });
    assert.equal(enquiry.status, "PROPOSAL_SENT");
    const lastTrail = await prisma.client.enquiryActivity.findFirstOrThrow({
      where: { enquiryId: ids.webEnquiry },
      orderBy: { createdAt: "desc" },
    });
    assert.equal(lastTrail.newStatus, "PROPOSAL_SENT");
    assert.equal(lastTrail.changedBy, exec1.email);

    const revised = expectOk(await api.post(`${path}/revise`, { version: 5 }, exec1.accessToken));
    assert.equal(revised.status, "DRAFT");
    assert.equal(revised.revision, 2);
    expectOk(
      await put(
        `${path}/items`,
        {
          version: 6,
          items: [
            { description: "Buffet per plate", quantity: 2, unitPriceMinor: 4_500_000, taxRateBp: 1800 },
          ],
        },
        exec1.accessToken,
      ),
    );
    const resent = expectOk(await api.post(`${path}/send`, { version: 7 }, exec1.accessToken));
    assert.deepEqual(
      resent.revisions.map((entry: { revision: number }) => entry.revision),
      [2, 1],
    );
    assert.equal(resent.revisions[1].totalMinor, 11_904_999, "the first revision stays frozen");
    const accepted = expectOk(
      await api.post(
        `${path}/decision`,
        { outcome: "ACCEPTED", note: "Signed quote by e-mail", version: 8 },
        exec1.accessToken,
      ),
    );
    assert.equal(accepted.status, "ACCEPTED");
    expectError(
      await api.post(`${path}/withdraw`, { reason: "Too late now", version: 9 }, exec1.accessToken),
      409,
      "INVALID_TRANSITION",
    );
    const listed = expectOk(
      await api.get("/admin/proposals?status=ACCEPTED", exec1.accessToken),
    ) as unknown as { id: string }[];
    assert.deepEqual(
      listed.map((entry) => entry.id),
      [ids.proposal],
    );
    assert.equal(
      (expectOk(await api.get("/admin/proposals", exec2.accessToken)) as unknown as unknown[]).length,
      0,
    );
  });

  it("wins the lead: the enquiry is CONFIRMED and WON is final", async () => {
    const lead = expectOk(await api.get(`/admin/leads/${ids.lead}`, exec1.accessToken));
    assert.equal(lead.stage, "PROPOSAL");
    const won = expectOk(
      await api.post(
        `/admin/leads/${ids.lead}/stage`,
        { stage: "WON", version: lead.version },
        exec1.accessToken,
      ),
    );
    assert.equal(won.stage, "WON");
    assert.ok(won.wonAt);
    expectError(
      await api.post(
        `/admin/leads/${ids.lead}/stage`,
        { stage: "NEGOTIATION", version: won.version },
        exec1.accessToken,
      ),
      409,
      "INVALID_TRANSITION",
    );
    const enquiry = await prisma.client.eventEnquiry.findUniqueOrThrow({ where: { id: ids.webEnquiry } });
    assert.equal(enquiry.status, "CONFIRMED");
  });

  it("merges the duplicate customer into the original, moving its leads and keeping the profile", async () => {
    expectError(
      await api.post(
        `/admin/customers/${ids.customerOriginal}/merge`,
        { duplicateId: ids.customerDuplicate, version: 1, reason: "Same person" },
        exec1.accessToken,
      ),
      404,
      "NOT_FOUND",
    );
    const merged = expectOk(
      await api.post(
        `/admin/customers/${ids.customerOriginal}/merge`,
        { duplicateId: ids.customerDuplicate, version: 1, reason: "Same person, two profiles" },
        manager.accessToken,
      ),
    );
    assert.deepEqual(
      merged.leads.map((lead: { id: string }) => lead.id),
      [ids.lead],
    );
    assert.equal(merged.interactions.length, 1);
    const old = expectOk(await api.get(`/admin/customers/${ids.customerDuplicate}?`, manager.accessToken));
    assert.equal(old.status, "MERGED");
    assert.equal(old.mergedIntoId, ids.customerOriginal);
    // The executive now reaches the surviving profile through the assigned lead.
    expectOk(await api.get(`/admin/customers/${ids.customerOriginal}`, exec1.accessToken));
    expectError(
      await patch(
        `/admin/customers/${ids.customerDuplicate}`,
        { city: "Delhi", version: old.version },
        manager.accessToken,
      ),
      409,
      "INVALID_TRANSITION",
    );
    const activity = expectOk(
      await api.get(`/admin/customers/${ids.customerOriginal}/activity`, manager.accessToken),
    );
    assert.ok(activity.audit.some((entry: { action: string }) => entry.action === "customer.merged_in"));
  });

  it("runs the managed event: project, team, tasks, run sheet, budget, expenses and incidents", async () => {
    expectError(await api.get("/admin/operations/projects", exec1.accessToken), 403, "FORBIDDEN");
    const startable = expectOk(
      await api.get("/admin/operations/startable-leads", eventManager.accessToken),
    ) as unknown as { id: string }[];
    assert.deepEqual(
      startable.map((entry) => entry.id),
      [ids.lead],
    );
    expectError(
      await api.post(
        "/admin/operations/projects",
        { leadId: ids.lead, managerId: crew.id },
        eventManager.accessToken,
      ),
      403,
      "FORBIDDEN",
      "managerId",
    );
    const project = expectOk(
      await api.post(
        "/admin/operations/projects",
        {
          leadId: ids.lead,
          startsAt: iso(120 * DAY),
          endsAt: iso(120 * DAY + 6 * 3_600_000),
          venue: "Rambagh lawns",
        },
        eventManager.accessToken,
      ),
      201,
    );
    ids.project = project.id;
    assert.equal(project.manager.id, eventManager.id);
    assert.equal(project.status, "PLANNING");
    assert.equal(project.requirements.length, 1);
    expectError(
      await api.post("/admin/operations/projects", { leadId: ids.lead }, eventManager.accessToken),
      409,
      "ALREADY_EXISTS",
      "leadId",
    );
    const path = `/admin/operations/projects/${ids.project}`;

    // The crew member sees nothing until they join the team.
    expectError(await api.get(path, crew.accessToken), 404, "NOT_FOUND");
    expectError(
      await api.post(
        `${path}/tasks`,
        { title: "Book generators", assigneeId: crew.id },
        eventManager.accessToken,
      ),
      422,
      "VALIDATION_FAILED",
      "assigneeId",
    );
    expectOk(
      await api.post(`${path}/members`, { staffId: crew.id, role: "Floor lead" }, eventManager.accessToken),
      201,
    );
    const withTask = expectOk(
      await api.post(
        `${path}/tasks`,
        { title: "Book generators", assigneeId: crew.id, dueAt: iso(10 * DAY), priority: "HIGH" },
        eventManager.accessToken,
      ),
      201,
    );
    const task = withTask.tasks[0];
    expectOk(await api.get(path, crew.accessToken));
    // Crew cannot add work (no operations.manage) but can move their own task.
    expectError(
      await api.post(`${path}/tasks`, { title: "Sneaky task" }, crew.accessToken),
      403,
      "FORBIDDEN",
    );
    const moved = expectOk(
      await api.post(
        `${path}/tasks/${task.id}/status`,
        { status: "DONE", version: task.version },
        crew.accessToken,
      ),
    );
    assert.equal(moved.tasks[0].status, "DONE");
    assert.ok(moved.tasks[0].completedAt);
    expectError(
      await api.post(`${path}/members`, { staffId: crew.id }, eventManager.accessToken),
      409,
      "ALREADY_EXISTS",
    );
    const myTasks = expectOk(
      await api.get("/admin/operations/tasks?assignee=me", crew.accessToken),
    ) as unknown as { id: string }[];
    assert.deepEqual(
      myTasks.map((entry) => entry.id),
      [task.id],
    );

    expectError(
      await api.post(
        `${path}/run-sheet`,
        { kind: "CUE", startsAt: iso(120 * DAY + 3_600_000), endsAt: iso(120 * DAY), title: "Couple entry" },
        eventManager.accessToken,
      ),
      422,
      "VALIDATION_FAILED",
      "endsAt",
    );
    const cue = expectOk(
      await api.post(
        `${path}/run-sheet`,
        { kind: "CUE", startsAt: iso(120 * DAY + 3_600_000), title: "Couple entry", ownerId: crew.id },
        eventManager.accessToken,
      ),
      201,
    );
    assert.equal(cue.runSheet.length, 1);
    expectOk(await del(`${path}/run-sheet/${cue.runSheet[0].id}`, eventManager.accessToken));

    const budget = expectOk(
      await api.post(
        `${path}/budget-lines`,
        { category: "CATERING", description: "Buffet", estimateMinor: 9_000_000 },
        eventManager.accessToken,
      ),
      201,
    );
    const lineId = budget.budget.lines[0].id;
    expectError(
      await api.post(
        `${path}/expenses`,
        {
          category: "CATERING",
          description: "Advance",
          amountMinor: 1_000_000,
          incurredOn: dateOnly(5 * DAY),
        },
        eventManager.accessToken,
      ),
      422,
      "VALIDATION_FAILED",
      "incurredOn",
    );
    expectError(
      await api.post(
        `${path}/expenses`,
        { category: "CATERING", description: "Advance", amountMinor: 0, incurredOn: dateOnly(0) },
        eventManager.accessToken,
      ),
      422,
      "VALIDATION_FAILED",
      "amountMinor",
    );
    const spent = expectOk(
      await api.post(
        `${path}/expenses`,
        {
          budgetLineId: lineId,
          category: "CATERING",
          description: "Advance to caterer",
          amountMinor: 2_500_000,
          incurredOn: dateOnly(0),
          vendorName: "Spice Route",
        },
        eventManager.accessToken,
      ),
      201,
    );
    expectOk(
      await api.post(
        `${path}/expenses`,
        { category: "DECOR", description: "Flowers deposit", amountMinor: 300_000, incurredOn: dateOnly(0) },
        eventManager.accessToken,
      ),
      201,
    );
    assert.deepEqual(spent.budget.totals, {
      estimateMinor: 9_000_000,
      spentMinor: 2_500_000,
      varianceMinor: 6_500_000,
    });
    const decor = expectOk(await api.get(path, eventManager.accessToken)).expenses.find(
      (entry: { category: string }) => entry.category === "DECOR",
    );
    expectError(
      await api.post(`${path}/expenses/${decor.id}/void`, {}, eventManager.accessToken),
      422,
      "VALIDATION_FAILED",
      "reason",
    );
    const voided = expectOk(
      await api.post(
        `${path}/expenses/${decor.id}/void`,
        { reason: "Entered twice by mistake" },
        eventManager.accessToken,
      ),
    );
    assert.equal(voided.budget.totals.spentMinor, 2_500_000);
    assert.equal(voided.expenses.length, 2, "a voided expense is kept");

    const reported = expectOk(
      await api.post(
        `${path}/incidents`,
        {
          title: "Generator fault",
          description: "Backup generator failed its test run.",
          category: "EQUIPMENT",
          severity: "HIGH",
          occurredAt: iso(-60_000),
        },
        crew.accessToken,
      ),
      201,
    );
    const incident = reported.incidents[0];
    expectError(
      await patch(`${path}/incidents/${incident.id}`, { status: "RESOLVED", version: 1 }, crew.accessToken),
      403,
      "FORBIDDEN",
    );
    expectError(
      await patch(
        `${path}/incidents/${incident.id}`,
        { status: "RESOLVED", version: 1 },
        eventManager.accessToken,
      ),
      422,
      "VALIDATION_FAILED",
      "resolution",
    );
    const resolved = expectOk(
      await patch(
        `${path}/incidents/${incident.id}`,
        { status: "RESOLVED", resolution: "Hired a replacement unit.", version: 1 },
        eventManager.accessToken,
      ),
    );
    assert.equal(resolved.incidents[0].status, "RESOLVED");
    assert.ok(resolved.incidents[0].resolvedAt);
    expectError(
      await patch(
        `${path}/incidents/${incident.id}`,
        { status: "OPEN", version: 2 },
        eventManager.accessToken,
      ),
      409,
      "INVALID_TRANSITION",
    );

    expectError(
      await api.post(
        `${path}/status`,
        { status: "COMPLETED", version: project.version },
        eventManager.accessToken,
      ),
      409,
      "INVALID_TRANSITION",
    );
    expectError(
      await api.post(
        `${path}/status`,
        { status: "CANCELLED", version: project.version },
        eventManager.accessToken,
      ),
      422,
      "VALIDATION_FAILED",
      "reason",
    );
    const confirmed = expectOk(
      await api.post(
        `${path}/status`,
        { status: "CONFIRMED", version: project.version },
        eventManager.accessToken,
      ),
    );
    assert.equal(confirmed.status, "CONFIRMED");

    const dashboard = expectOk(await api.get("/admin/operations/dashboard", crew.accessToken));
    assert.equal(dashboard.byStatus.CONFIRMED, 1);
    assert.equal(dashboard.activeBudget.spentMinor, 2_500_000);
    const incidents = expectOk(
      await api.get("/admin/operations/incidents?status=RESOLVED", crew.accessToken),
    ) as unknown as unknown[];
    assert.equal(incidents.length, 1);

    // Project notes and files use the CRM records, limited by project access.
    expectOk(
      await api.post(
        "/admin/crm/notes",
        { subjectType: "project", subjectId: ids.project, body: "Load-in from 6 am." },
        eventManager.accessToken,
      ),
      201,
    );
    expectError(
      await api.post(
        "/admin/crm/notes",
        { subjectType: "project", subjectId: ids.project, body: "Crew note" },
        crew.accessToken,
      ),
      403,
      "FORBIDDEN",
    );
    expectError(
      await api.get(`/admin/crm/notes?subjectType=project&subjectId=${ids.project}`, exec1.accessToken),
      403,
      "FORBIDDEN",
    );
  });

  it("keeps activity logs for every record, including the website's status trail", async () => {
    const enquiry = expectOk(await api.get(`/admin/enquiries/${ids.webEnquiry}/activity`, exec1.accessToken));
    const actions = enquiry.audit.map((entry: { action: string }) => entry.action);
    for (const action of [
      "enquiry.assigned",
      "enquiry.triaged",
      "enquiry.status_changed",
      "enquiry.follow_up_scheduled",
      "enquiry.follow_up_completed",
      "enquiry.note_added",
      "enquiry.attachment_added",
      "enquiry.converted",
    ]) {
      assert.ok(actions.includes(action), `missing ${action}`);
    }
    assert.deepEqual(
      enquiry.statusTrail.map((entry: { newStatus: string }) => entry.newStatus),
      ["CONFIRMED", "PROPOSAL_SENT", "QUALIFIED", "CONTACTED"],
    );
    const lead = expectOk(await api.get(`/admin/leads/${ids.lead}/activity`, exec1.accessToken));
    const leadActions = lead.audit.map((entry: { action: string }) => entry.action);
    for (const action of [
      "lead.converted_from_enquiry",
      "lead.requirement_added",
      "lead.stage_changed",
      "proposal.created",
      "proposal.sent",
      "proposal.revised",
      "proposal.accepted",
    ]) {
      assert.ok(leadActions.includes(action), `missing ${action}`);
    }
    // Each entry names who acted, so the admin screens need no staff directory to show it.
    assert.ok(
      lead.audit.every(
        (entry: { actorStaffId: string | null; actorName: string | null }) =>
          !entry.actorStaffId || typeof entry.actorName === "string",
      ),
    );
    const project = expectOk(
      await api.get(`/admin/operations/projects/${ids.project}/activity`, eventManager.accessToken),
    );
    const projectActions = project.audit.map((entry: { action: string }) => entry.action);
    for (const action of [
      "project.created",
      "project.member_added",
      "project.task_added",
      "project.task_status_changed",
      "project.expense_voided",
      "project.incident_reported",
      "project.status_changed",
      "project.note_added",
    ]) {
      assert.ok(projectActions.includes(action), `missing ${action}`);
    }
  });

  it("leaves the website's enquiry tables exactly as they were (columns unchanged)", async () => {
    const columns = await prisma.client.$queryRaw<{ column_name: string }[]>`
      SELECT column_name FROM information_schema.columns WHERE table_name = 'event_enquiries' ORDER BY column_name`;
    assert.deepEqual(
      columns.map((entry) => entry.column_name),
      [
        "company_name",
        "consent_to_contact",
        "created_at",
        "customer_email",
        "customer_name",
        "customer_phone",
        "date_flexible",
        "enquiry_reference",
        "estimated_budget",
        "event_city",
        "event_date",
        "event_description",
        "event_location",
        "event_type",
        "expected_guests",
        "id",
        "idempotency_key_hash",
        "internal_notes",
        "preferred_contact_method",
        "priority",
        "service_category",
        "status",
        "updated_at",
        "venue_status",
      ],
    );
    const activityColumns = await prisma.client.$queryRaw<{ column_name: string }[]>`
      SELECT column_name FROM information_schema.columns WHERE table_name = 'enquiry_activity' ORDER BY column_name`;
    assert.deepEqual(
      activityColumns.map((entry) => entry.column_name),
      ["changed_by", "created_at", "enquiry_id", "id", "new_status", "previous_status"],
    );
  });
});

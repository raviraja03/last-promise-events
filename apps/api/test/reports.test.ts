import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { after, before, describe, it } from "node:test";

import { createFirstSuperAdmin } from "../src/cli/super-admin.js";
import { Prisma, PrismaService } from "../src/infrastructure/prisma/index.js";
import { PERMISSION_KEYS } from "../src/modules/rbac/index.js";
import { csvCell, MAX_RANGE_DAYS, resolveRange, rupees } from "../src/modules/reports/index.js";
import { type RunningApp, startApp } from "./helpers.js";
import { startTestDatabase, type TestDatabase } from "./support/database.js";
import { freshIp, type Reply, signIn, StaffApi, StaffUser } from "./support/staff-api.js";

/**
 * Phase 10 (D28): reports, the dashboard and CSV exports against the real API, real migrations (the
 * report_* views) and an in-memory PostgreSQL. Records are seeded with fixed timestamps in November
 * 2026 so every figure can be checked by hand and against the base tables. Scenarios share state.
 */

const PASSWORD = "a-long-test-password-1";
const REASON = "Reports test scenario";
const NOV = "from=2026-11-01&to=2026-11-30";

const sa = new StaffUser("sa@example.test", PASSWORD);
const cityReporter = new StaffUser("city-reporter@example.test", PASSWORD);
const financeReporter = new StaffUser("finance-reporter@example.test", PASSWORD);
const cityExporter = new StaffUser("city-exporter@example.test", PASSWORD);
const reader = new StaffUser("reader@example.test", PASSWORD);
const nobody = new StaffUser("nobody@example.test", PASSWORD);

const roles: Record<string, string> = {};
let database: TestDatabase;
let running: RunningApp;
let api: StaffApi;
let prisma: PrismaService;
let saId: string;
const ids: Record<string, string> = {};
let counter = 0;

function expectOk(reply: Reply, status = 200): Record<string, any> {
  assert.equal(reply.status, status, JSON.stringify(reply.body));
  return reply.body.data as Record<string, any>;
}

function expectError(reply: Reply, status: number, code: string): Record<string, any> {
  assert.equal(reply.status, status, JSON.stringify(reply.body));
  assert.equal(reply.body.error.code, code);
  return reply.body.error as Record<string, any>;
}

async function download(path: string, token: string) {
  const response = await fetch(`${api.baseUrl}/api/v1/admin/reports/exports/${path}`, {
    headers: { Authorization: `Bearer ${token}`, "X-Forwarded-For": freshIp() },
  });
  const bytes = Buffer.from(await response.arrayBuffer());
  // fetch's text() drops a UTF-8 byte-order mark, so check for it on the raw bytes.
  const bom = bytes.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf]));
  return { status: response.status, headers: response.headers, bom, text: bytes.toString("utf8") };
}

/** Parses the simple CSV the exports write (quoted cells may contain commas and quotes). */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  for (const line of text
    .replace(/^\uFEFF/, "")
    .split("\r\n")
    .filter(Boolean)) {
    const cells: string[] = [];
    let cell = "";
    let quoted = false;
    for (let index = 0; index < line.length; index += 1) {
      const char = line[index]!;
      if (quoted) {
        if (char === '"' && line[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else if (char === '"') quoted = false;
        else cell += char;
      } else if (char === '"') quoted = true;
      else if (char === ",") {
        cells.push(cell);
        cell = "";
      } else cell += char;
    }
    cells.push(cell);
    rows.push(cells);
  }
  return rows;
}

async function createRole(key: string, grants: { permissionKey: string; scopeType: string }[]) {
  const created = expectOk(
    await api.post("/admin/roles", { key, name: key, reason: REASON }, sa.accessToken),
    201,
  );
  expectOk(
    await api.call("PUT", `/admin/roles/${created.id}/grants`, {
      body: { grants, reason: REASON },
      token: sa.accessToken,
    }),
  );
  roles[key] = created.id as string;
}

async function onboard(
  user: StaffUser,
  roleKey: string | null,
  scope?: { scopeType: string; scopeId: string },
) {
  const reply = await api.post(
    "/admin/staff/invitations",
    {
      email: user.email,
      fullName: user.email.split("@")[0],
      reason: REASON,
      roleIds: roleKey ? [roles[roleKey]] : [],
    },
    sa.accessToken,
  );
  const staffId = expectOk(reply, 201).staff.id as string;
  const token = await api.outboxToken(user.email, "staff-invitation");
  expectOk(await api.post("/admin/auth/invitations/accept", { token, password: user.password }));
  if (scope) {
    expectOk(
      await api.post(`/admin/staff/${staffId}/scopes`, { ...scope, reason: REASON }, sa.accessToken),
      201,
    );
  }
  await signIn(api, user);
}

const hex = (seed: string) => createHash("sha256").update(seed).digest("hex");
const at = (iso: string) => new Date(iso);

interface OrderSeed {
  event: string;
  status: "CONFIRMED" | "CANCELLED" | "EXPIRED" | "PENDING_PAYMENT";
  tickets: number;
  totalMinor: number;
  createdAt: string;
  confirmedAt?: string;
  cancelledAt?: string;
  staff?: boolean;
  payment?: "CAPTURED" | "CREATED";
  ticketStates?: ("VALID" | "CHECKED_IN" | "CANCELLED")[];
}

async function order(seed: OrderSeed) {
  counter += 1;
  const db = prisma.client;
  const reference = `LPB-${String(counter).padStart(8, "0")}`;
  const created = at(seed.createdAt);
  const open = seed.status === "PENDING_PAYMENT";
  const row = await db.ticketOrder.create({
    data: {
      reference,
      eventId: ids[seed.event]!,
      status: seed.status,
      channel: seed.staff ? "STAFF" : "WEB",
      buyerName: `Secret Buyer ${counter}`,
      buyerEmail: `secret.buyer.${counter}@example.test`,
      buyerEmailNormalized: `secret.buyer.${counter}@example.test`,
      buyerPhone: `+9198765${String(counter).padStart(5, "0")}`,
      createdByStaffId: seed.staff ? saId : null,
      idempotencyKeyHash: hex(`idem-${counter}`),
      requestHash: hex(`req-${counter}`),
      ticketCount: seed.tickets,
      subtotalMinor: BigInt(seed.totalMinor),
      totalMinor: BigInt(seed.totalMinor),
      holdExpiresAt: open || seed.status === "EXPIRED" ? new Date(created.getTime() + 600_000) : null,
      confirmedAt: seed.status === "CONFIRMED" ? at(seed.confirmedAt!) : null,
      cancelledAt: seed.status === "CANCELLED" ? at(seed.cancelledAt!) : null,
      cancelReason: seed.status === "CANCELLED" ? "Test cancellation" : null,
      expiredAt: seed.status === "EXPIRED" ? new Date(created.getTime() + 600_000) : null,
      createdAt: created,
    },
  });
  if (seed.confirmedAt) {
    await db.ticketOrderStatusHistory.create({
      data: {
        orderId: row.id,
        fromStatus: "PENDING_PAYMENT",
        toStatus: "CONFIRMED",
        actorType: "GATEWAY",
        createdAt: at(seed.confirmedAt),
      },
    });
  }
  if (seed.payment) {
    await db.payment.create({
      data: {
        orderId: row.id,
        orderReference: reference,
        provider: "fake",
        providerOrderId: `fake_order_${counter}`,
        amountMinor: BigInt(seed.totalMinor),
        status: seed.payment,
        providerPaymentId: seed.payment === "CAPTURED" ? `fake_pay_${counter}` : null,
        capturedAt: seed.payment === "CAPTURED" ? at(seed.confirmedAt!) : null,
        createdAt: created,
      },
    });
  }
  for (const [index, state] of (seed.ticketStates ?? []).entries()) {
    await db.ticket.create({
      data: {
        number: `${reference}-${String(index + 1).padStart(2, "0")}`,
        orderId: row.id,
        orderReference: reference,
        eventId: ids[seed.event]!,
        ticketTypeId: ids[`${seed.event}-type`]!,
        ticketTypeName: "General",
        holderName: `Secret Holder ${counter}`,
        status: state,
        tokenHash: hex(`token-${counter}-${index}`),
        issuedAt: at(seed.confirmedAt ?? seed.createdAt),
        checkedInAt: state === "CHECKED_IN" ? at("2026-11-20T14:00:00Z") : null,
        checkedInById: state === "CHECKED_IN" ? saId : null,
        cancelledAt: state === "CANCELLED" ? at("2026-11-08T06:00:00Z") : null,
        cancelReason: state === "CANCELLED" ? "Test" : null,
      },
    });
  }
  return { id: row.id, reference };
}

async function seed() {
  const db = prisma.client;
  const jaipur = await db.city.create({ data: { slug: "jaipur", name: "Jaipur", state: "Rajasthan" } });
  const pune = await db.city.create({ data: { slug: "pune", name: "Pune", state: "Maharashtra" } });
  ids.jaipur = jaipur.id;
  ids.pune = pune.id;
  const category = await db.eventCategory.create({ data: { slug: "concerts", name: "Concerts" } });
  const event = async (
    key: string,
    cityId: string,
    title: string,
    startsAt: string,
    capacity: number,
    sold: number,
    held: number,
  ) => {
    const row = await db.catalogueEvent.create({
      data: {
        slug: key,
        title,
        summary: "Test event",
        categoryId: category.id,
        cityId,
        status: "PUBLISHED",
        publishedAt: at("2026-10-01T00:00:00Z"),
        startsAt: at(startsAt),
        endsAt: new Date(at(startsAt).getTime() + 4 * 3_600_000),
      },
    });
    ids[key] = row.id;
    const type = await db.ticketType.create({
      data: {
        eventId: row.id,
        name: "General",
        kind: "GENERAL",
        priceMinor: 50_000n,
        capacity,
        maxPerOrder: 10,
        soldCount: sold,
        heldCount: held,
      },
    });
    ids[`${key}-type`] = type.id;
  };
  await event("e1", jaipur.id, "Sufi Night", "2026-11-20T13:30:00Z", 100, 6, 2);
  await event("e2", pune.id, "=Pune Live", "2026-11-25T13:30:00Z", 40, 1, 0);
  await event("e3", jaipur.id, "Spring Gala", "2027-03-01T13:30:00Z", 10, 0, 0);

  // Sufi Night (Jaipur): two confirmed, one cancelled after confirmation, one expired, one pending,
  // and one confirmed in October (outside the November range).
  ids.o1 = (
    await order({
      event: "e1",
      status: "CONFIRMED",
      tickets: 2,
      totalMinor: 100_000,
      createdAt: "2026-11-05T10:00:00Z",
      confirmedAt: "2026-11-05T10:05:00Z",
      payment: "CAPTURED",
      ticketStates: ["CHECKED_IN", "VALID"],
    })
  ).reference;
  // Created 19:00 UTC = 00:30 IST on 6 November: it belongs to 6 November in every report.
  ids.o2 = (
    await order({
      event: "e1",
      status: "CONFIRMED",
      tickets: 3,
      totalMinor: 150_000,
      createdAt: "2026-11-05T19:00:00Z",
      confirmedAt: "2026-11-05T19:00:00Z",
      staff: true,
      payment: "CAPTURED",
      ticketStates: ["CHECKED_IN", "CHECKED_IN", "CANCELLED"],
    })
  ).reference;
  ids.o3 = (
    await order({
      event: "e1",
      status: "CANCELLED",
      tickets: 1,
      totalMinor: 50_000,
      createdAt: "2026-11-07T06:00:00Z",
      confirmedAt: "2026-11-07T06:05:00Z",
      cancelledAt: "2026-11-08T06:00:00Z",
      payment: "CAPTURED",
      ticketStates: ["CANCELLED"],
    })
  ).reference;
  ids.o4 = (
    await order({
      event: "e1",
      status: "EXPIRED",
      tickets: 2,
      totalMinor: 100_000,
      createdAt: "2026-11-09T06:00:00Z",
      payment: "CREATED",
    })
  ).reference;
  ids.o5 = (
    await order({
      event: "e1",
      status: "PENDING_PAYMENT",
      tickets: 2,
      totalMinor: 100_000,
      createdAt: "2026-11-10T06:00:00Z",
    })
  ).reference;
  ids.o6 = (
    await order({
      event: "e1",
      status: "CONFIRMED",
      tickets: 1,
      totalMinor: 50_000,
      createdAt: "2026-10-20T06:00:00Z",
      confirmedAt: "2026-10-20T06:05:00Z",
      payment: "CAPTURED",
      ticketStates: ["VALID"],
    })
  ).reference;
  // =Pune Live (Pune): one confirmed.
  ids.p1 = (
    await order({
      event: "e2",
      status: "CONFIRMED",
      tickets: 1,
      totalMinor: 80_000,
      createdAt: "2026-11-12T06:00:00Z",
      confirmedAt: "2026-11-12T06:05:00Z",
      payment: "CAPTURED",
      ticketStates: ["VALID"],
    })
  ).reference;

  await db.reconciliationIssue.create({
    data: {
      kind: "AMOUNT_MISMATCH",
      dedupeKey: "mismatch-1",
      status: "OPEN",
      provider: "fake",
      amountMinor: 1_000n,
      detail: "Test",
      detectedAt: at("2026-11-15T06:00:00Z"),
    },
  });
  await db.reconciliationIssue.create({
    data: {
      kind: "UNKNOWN_PROVIDER_ORDER",
      dedupeKey: "unknown-1",
      status: "RESOLVED",
      provider: "fake",
      detail: "Test",
      detectedAt: at("2026-10-01T06:00:00Z"),
      resolvedAt: at("2026-11-02T06:00:00Z"),
      resolution: "Checked",
    },
  });

  // CRM
  const exec1 = await db.staffAccount.create({
    data: { email: "exec1@example.test", fullName: "Asha Exec", status: "ACTIVE" },
  });
  const exec2 = await db.staffAccount.create({
    data: { email: "exec2@example.test", fullName: "Ravi Exec", status: "ACTIVE" },
  });
  ids.exec1 = exec1.id;
  ids.exec2 = exec2.id;
  const customer = await db.crmCustomer.create({
    data: {
      fullName: "Secret Customer",
      email: "secret.customer@example.test",
      emailNormalized: "secret.customer@example.test",
      phone: "+919811112222",
    },
  });
  const enquiry = async (key: string, createdAt: string) =>
    (ids[key] = (
      await db.eventEnquiry.create({
        data: {
          enquiryReference: `ENQ-${key}`,
          idempotencyKeyHash: hex(`enq-${key}`),
          customerName: "Secret Enquirer",
          customerEmail: "secret.enquirer@example.test",
          customerPhone: "+919800000001",
          preferredContactMethod: "email",
          serviceCategory: "weddings",
          eventType: "Wedding",
          eventCity: "Jaipur",
          venueStatus: "booked",
          consentToContact: true,
          createdAt: at(createdAt),
        },
      })
    ).id);
  await enquiry("q1", "2026-11-03T06:00:00Z");
  await enquiry("q2", "2026-11-04T06:00:00Z");
  await enquiry("q3", "2026-10-04T06:00:00Z");
  const lead = async (key: string, data: Record<string, unknown>) =>
    (ids[key] = (
      await db.crmLead.create({
        data: { title: "Secret Customer wedding", customerId: customer.id, ...data } as never,
      })
    ).id);
  const assigned = (staffId: string) => ({ assigneeId: staffId, assignedAt: at("2026-11-01T06:00:00Z") });
  await lead("l1", {
    stage: "WON",
    source: "WEBSITE",
    ...assigned(exec1.id),
    budgetMinor: 50_000_000n,
    wonAt: at("2026-11-20T06:00:00Z"),
    createdAt: at("2026-11-04T06:00:00Z"),
  });
  await lead("l2", {
    stage: "LOST",
    source: "PHONE",
    ...assigned(exec1.id),
    lostReason: "Budget",
    lostAt: at("2026-11-21T06:00:00Z"),
    createdAt: at("2026-11-06T06:00:00Z"),
  });
  await lead("l3", {
    stage: "QUALIFIED",
    source: "REFERRAL",
    ...assigned(exec2.id),
    budgetMinor: 20_000_000n,
    createdAt: at("2026-11-08T06:00:00Z"),
  });
  await lead("l4", { stage: "NEW", source: "WEBSITE", createdAt: at("2026-11-09T06:00:00Z") });
  await lead("l5", {
    stage: "PROPOSAL",
    source: "EMAIL",
    ...assigned(exec2.id),
    budgetMinor: 10_000_000n,
    createdAt: at("2026-10-09T06:00:00Z"),
  });
  await db.enquiryCrm.create({ data: { enquiryId: ids.q2!, source: "PHONE", leadId: ids.l1! } });
  const followUp = async (assigneeId: string, status: string, dueAt: string, completedAt: string | null) =>
    db.crmFollowUp.create({
      data: {
        subjectType: "lead",
        subjectId: ids.l1!,
        subjectLabel: "Secret label",
        title: "Call",
        dueAt: at(dueAt),
        assigneeId,
        status,
        completedAt: completedAt ? at(completedAt) : null,
      },
    });
  await followUp(exec1.id, "DONE", "2026-11-10T06:00:00Z", "2026-11-10T05:00:00Z");
  await followUp(exec1.id, "DONE", "2026-11-11T06:00:00Z", "2026-11-12T06:00:00Z");
  await followUp(exec2.id, "OPEN", "2026-11-20T06:00:00Z", null);
  await followUp(exec2.id, "CANCELLED", "2026-11-21T06:00:00Z", "2026-11-19T06:00:00Z");

  // Operations
  const project = await db.eventProject.create({
    data: {
      name: "Royal Wedding",
      leadId: ids.l1!,
      customerId: customer.id,
      status: "IN_PROGRESS",
      startsAt: at("2026-11-15T06:00:00Z"),
    },
  });
  ids.project = project.id;
  await db.budgetLine.create({
    data: { projectId: project.id, category: "VENUE", description: "Venue", estimateMinor: 100_000n },
  });
  await db.budgetLine.create({
    data: { projectId: project.id, category: "DECOR", description: "Decor", estimateMinor: 50_000n },
  });
  const expense = (amount: bigint, incurredOn: string, status: string, vendorName: string) =>
    db.projectExpense.create({
      data: {
        projectId: project.id,
        category: "DECOR",
        description: "Secret description",
        amountMinor: amount,
        incurredOn: at(`${incurredOn}T00:00:00Z`),
        status,
        voidReason: status === "VOID" ? "Duplicate" : null,
        vendorName,
      },
    });
  await expense(60_000n, "2026-11-10", "RECORDED", "=SUM(A1)");
  await expense(20_000n, "2026-11-11", "VOID", "Flowers Co");
  await expense(100_000n, "2026-10-30", "RECORDED", "Lights Co");
  const task = (status: string, dueAt: string, completedAt: string | null) =>
    db.projectTask.create({
      data: {
        projectId: project.id,
        title: "Secret task title",
        status,
        dueAt: at(dueAt),
        completedAt: completedAt ? at(completedAt) : null,
        assigneeId: exec1.id,
      },
    });
  await task("DONE", "2026-11-10T06:00:00Z", "2026-11-09T06:00:00Z");
  await task("DONE", "2026-11-11T06:00:00Z", "2026-11-13T06:00:00Z");
  await task("TODO", "2026-11-25T06:00:00Z", null);
  await task("CANCELLED", "2026-11-26T06:00:00Z", null);
  await task("BLOCKED", "2027-01-05T06:00:00Z", null);
  const incident = (severity: string, status: string, occurredAt: string, resolvedAt: string | null) =>
    db.projectIncident.create({
      data: {
        projectId: project.id,
        title: "Secret incident",
        description: "Secret",
        category: "SAFETY",
        severity,
        status,
        occurredAt: at(occurredAt),
        resolvedAt: resolvedAt ? at(resolvedAt) : null,
        resolution: resolvedAt ? "Fixed" : null,
      },
    });
  await incident("HIGH", "RESOLVED", "2026-11-15T10:00:00Z", "2026-11-15T16:00:00Z");
  await incident("HIGH", "OPEN", "2026-11-16T10:00:00Z", null);
  await incident("LOW", "CLOSED", "2026-11-17T10:00:00Z", "2026-11-17T12:00:00Z");
}

describe("reports, dashboard and exports (Phase 10)", () => {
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
        STAFF_MFA_ENCRYPTION_KEY: Buffer.alloc(32, 5).toString("base64"),
        BOOKING_SWEEP_INTERVAL_SECONDS: "0",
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
    saId = (await prisma.client.staffAccount.findUniqueOrThrow({ where: { email: sa.email } })).id;
    await seed();
    await createRole("city_reporter", [{ permissionKey: "reports.read", scopeType: "CITY" }]);
    await createRole("finance_reporter", [
      { permissionKey: "reports.read", scopeType: "GLOBAL" },
      { permissionKey: "payments.read", scopeType: "GLOBAL" },
    ]);
    await createRole("city_exporter", [
      { permissionKey: "reports.read", scopeType: "CITY" },
      { permissionKey: "reports.export", scopeType: "CITY" },
    ]);
    await createRole("report_reader", [{ permissionKey: "reports.read", scopeType: "GLOBAL" }]);
    await onboard(cityReporter, "city_reporter", { scopeType: "CITY", scopeId: ids.jaipur! });
    await onboard(financeReporter, "finance_reporter");
    await onboard(cityExporter, "city_exporter", { scopeType: "CITY", scopeId: ids.jaipur! });
    await onboard(reader, "report_reader");
    await onboard(nobody, null);
  });

  after(async () => {
    await running?.close();
    await database?.stop();
  });

  it("stores the instant the code meant: API sessions run in UTC whatever the server default (D29)", async () => {
    const zone = await prisma.client.$queryRaw<{ tz: string }[]>`SELECT current_setting('TimeZone') AS tz`;
    assert.equal(zone[0]!.tz, "UTC");
    // o2 was written through Prisma as 2026-11-05T19:00:00Z; SQL must see that instant, not a shifted one.
    const stored = await prisma.client.$queryRaw<{ same: boolean }[]>`
      SELECT created_at = '2026-11-05T19:00:00+00:00'::timestamptz AS same FROM ticket_orders WHERE reference = ${ids.o2}`;
    assert.equal(stored[0]!.same, true);
  });

  it("registers reports.read and reports.export", () => {
    assert.ok(PERMISSION_KEYS.includes("reports.read"));
    assert.ok(PERMISSION_KEYS.includes("reports.export"));
  });

  it("the report views carry no customer contact details, tokens or staff e-mail (D28.4)", async () => {
    const columns = await prisma.client.$queryRaw<{ table_name: string; column_name: string }[]>(Prisma.sql`
      SELECT table_name, column_name FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name LIKE 'report\\_%' ORDER BY table_name`);
    const views = new Set(columns.map((row) => row.table_name));
    assert.equal(views.size, 14, [...views].join(", "));
    const forbidden =
      /email|phone|buyer|holder|customer_name|full_name_?$|token|password|ip_hash|user_agent|notes|description|resolution|detail|reason|address|title$/;
    const allowed = new Set([
      "report_staff.full_name",
      "report_event_inventory.title",
      "report_ticket_orders.event_title",
      "report_payments.event_title",
    ]);
    const leaks = columns
      .map((row) => `${row.table_name}.${row.column_name}`)
      .filter((name) => forbidden.test(name.split(".")[1]!) && !allowed.has(name));
    assert.deepEqual(leaks, []);
  });

  it("resolves IST date ranges and refuses ranges over 366 days or reversed", async () => {
    const now = at("2026-12-21T20:00:00Z"); // 01:30 IST on 22 December
    const range = resolveRange({}, now);
    assert.equal(range.to, "2026-12-22");
    assert.equal(range.from, "2026-11-23");
    assert.equal(range.days.length, 30);
    assert.equal(range.start.toISOString(), "2026-11-22T18:30:00.000Z");
    assert.equal(range.end.toISOString(), "2026-12-22T18:30:00.000Z");
    assert.equal(resolveRange({ from: "2025-01-01", to: "2026-01-01" }).days.length, MAX_RANGE_DAYS);
    assert.throws(() => resolveRange({ from: "2025-01-01", to: "2026-01-02" }));
    let reply = await api.get("/admin/reports/bookings?from=2025-01-01&to=2026-01-02", sa.accessToken);
    assert.match(JSON.stringify(expectError(reply, 422, "VALIDATION_FAILED")), /at most 366 days/);
    reply = await api.get("/admin/reports/bookings?from=2026-11-30&to=2026-11-01", sa.accessToken);
    expectError(reply, 422, "VALIDATION_FAILED");
    reply = await api.get("/admin/reports/bookings?from=2026-02-30&to=2026-03-01", sa.accessToken);
    expectError(reply, 422, "VALIDATION_FAILED");
  });

  it("booking figures match the seeded records, with IST day buckets", async () => {
    const report = expectOk(await api.get(`/admin/reports/bookings?${NOV}`, sa.accessToken));
    assert.deepEqual(report.created, { orders: 6, tickets: 11 });
    // Checked against the base table independently of the views.
    const start = at("2026-10-31T18:30:00Z");
    const end = at("2026-11-30T18:30:00Z");
    assert.equal(await prisma.client.ticketOrder.count({ where: { createdAt: { gte: start, lt: end } } }), 6);
    assert.deepEqual(report.conversion, { created: 6, reachedConfirmation: 4, rate: 0.6667 });
    const status = Object.fromEntries(report.byStatus.map((row: any) => [row.status, row.orders]));
    assert.deepEqual(status, {
      PENDING_PAYMENT: 1,
      PAYMENT_FAILED: 0,
      CONFIRMED: 3,
      EXPIRED: 1,
      CANCELLED: 1,
      PAID_UNFULFILLABLE: 0,
    });
    const channel = Object.fromEntries(
      report.byChannel.map((row: any) => [row.channel, [row.orders, row.reachedConfirmation]]),
    );
    assert.deepEqual(channel, { WEB: [5, 3], STAFF: [1, 1] });
    // o1, o2, o3 (cancelled since) and p1 were confirmed in November; o6 in October.
    assert.deepEqual(report.confirmed, { orders: 4, tickets: 7, cancelledSince: 1 });
    assert.deepEqual(report.cancellations, { orders: 1, tickets: 1, afterConfirmation: 1 });
    assert.equal(report.trend.length, 30);
    const day = (d: string) => report.trend.find((row: any) => row.day === d);
    assert.deepEqual(day("2026-11-05"), { day: "2026-11-05", created: 1, confirmed: 1, cancelled: 0 });
    assert.deepEqual(day("2026-11-06"), { day: "2026-11-06", created: 1, confirmed: 1, cancelled: 0 });
    assert.deepEqual(day("2026-11-08"), { day: "2026-11-08", created: 0, confirmed: 0, cancelled: 1 });
    assert.equal(
      report.trend.reduce((sum: number, row: any) => sum + row.created, 0),
      6,
    );
  });

  it("finance shows recorded facts only: gross captured, collection, settlement check, no net figure", async () => {
    const report = expectOk(await api.get(`/admin/reports/finance?${NOV}`, sa.accessToken));
    assert.deepEqual(report.gross, { capturedPayments: 4, capturedMinor: 380_000 });
    const captured = await prisma.client.payment.aggregate({
      where: {
        status: "CAPTURED",
        capturedAt: { gte: at("2026-10-31T18:30:00Z"), lt: at("2026-11-30T18:30:00Z") },
      },
      _sum: { amountMinor: true },
    });
    assert.equal(Number(captured._sum.amountMinor), report.gross.capturedMinor);
    assert.deepEqual(report.collection, {
      paymentsStarted: 5,
      startedMinor: 480_000,
      paymentsCaptured: 4,
      capturedMinor: 380_000,
      rate: 0.8,
    });
    assert.equal(report.bookingAmounts.ordersConfirmed, 4);
    assert.equal(report.bookingAmounts.totalMinor, 380_000);
    assert.equal(report.bookingAmounts.taxMinor, 0);
    assert.equal(report.bookingAmounts.provisionalOrders, 4);
    assert.equal(report.bookingAmounts.cancelledSince, 1);
    assert.equal(report.settlementCheck.capturedOnConfirmedOrdersMinor, 330_000);
    assert.deepEqual(report.settlementCheck.capturedOnOtherOrders, [
      { orderStatus: "CANCELLED", payments: 1, capturedMinor: 50_000 },
    ]);
    const issues = Object.fromEntries(
      report.reconciliation.map((row: any) => [row.kind, [row.opened, row.resolved, row.openNow]]),
    );
    assert.deepEqual(issues.AMOUNT_MISMATCH, [1, 0, 1]);
    assert.deepEqual(issues.UNKNOWN_PROVIDER_ORDER, [0, 1, 0]);
    assert.match(report.notRecorded.refunds, /Not recorded/);
    assert.match(report.notRecorded.gatewayFees, /Not recorded/);
    assert.match(report.notRecorded.netRevenue, /Not calculated/);
    assert.ok(!("net" in report) && !("netRevenueMinor" in report));
    const day = (d: string) => report.trend.find((row: any) => row.day === d).capturedMinor;
    assert.equal(day("2026-11-05"), 100_000);
    assert.equal(day("2026-11-06"), 150_000); // captured 19:00 UTC on the 5th = 6 November IST
    // One event: Pune's figures only, and reconciliation (not tied to events) is left out.
    const pune = expectOk(await api.get(`/admin/reports/finance?${NOV}&eventId=${ids.e2}`, sa.accessToken));
    assert.equal(pune.gross.capturedMinor, 80_000);
    assert.equal(pune.reconciliation, null);
  });

  it("event performance: capacity, sales, attendance and cancellations per event", async () => {
    const reply = await api.get(`/admin/reports/events?${NOV}`, sa.accessToken);
    const report = expectOk(reply);
    assert.equal(reply.body.meta.totalItems, 2);
    assert.deepEqual(report.totals, {
      events: 2,
      capacity: 140,
      sold: 7,
      held: 2,
      sellThrough: 0.05,
      ticketsIssued: 8,
      ticketsCheckedIn: 3,
      ticketsCancelled: 2,
      attendanceRate: 0.5,
    });
    const e1 = report.items.find((row: any) => row.eventId === ids.e1);
    assert.equal(e1.ordersConfirmed, 3);
    assert.equal(e1.ticketsBooked, 6);
    assert.equal(e1.ordersCancelled, 1);
    assert.equal(e1.ordersCancelledAfterConfirmation, 1);
    assert.equal(e1.ordersExpired, 1);
    assert.equal(e1.ticketsIssued, 7);
    assert.equal(e1.ticketsCheckedIn, 3);
    assert.equal(e1.ticketsCancelled, 2);
    assert.equal(e1.attendanceRate, 0.6);
    assert.equal(e1.available, 92);
    assert.equal(e1.grossCapturedMinor, 350_000);
    assert.equal(
      await prisma.client.ticket.count({ where: { eventId: ids.e1, status: "CHECKED_IN" } }),
      e1.ticketsCheckedIn,
    );
  });

  it("CRM: sources, conversion, win rate, pipeline, follow-ups and executives", async () => {
    const report = expectOk(await api.get(`/admin/reports/crm?${NOV}`, sa.accessToken));
    assert.equal(report.enquiries.total, 2);
    assert.equal(report.enquiries.convertedToLead, 1);
    assert.deepEqual(report.enquiries.bySource.map((row: any) => [row.source, row.enquiries]).sort(), [
      ["PHONE", 1],
      ["WEBSITE", 1],
    ]);
    assert.equal(report.leads.total, 4);
    assert.equal(report.leads.won, 1);
    assert.equal(report.leads.lost, 1);
    assert.equal(report.leads.open, 2);
    assert.equal(report.leads.unassigned, 1);
    assert.equal(report.leads.winRate, 0.5);
    const pipeline = Object.fromEntries(
      report.pipeline.stages.map((row: any) => [row.stage, [row.leads, row.estimatedBudgetMinor]]),
    );
    assert.deepEqual(pipeline, {
      NEW: [1, 0],
      CONTACTED: [0, 0],
      QUALIFIED: [1, 20_000_000],
      PROPOSAL: [1, 10_000_000],
      NEGOTIATION: [0, 0],
    });
    assert.deepEqual(
      { ...report.followUps },
      { due: 4, doneOnTime: 1, doneLate: 1, overdue: 1, upcoming: 0, cancelled: 1, onTimeRate: 0.3333 },
    );
    const asha = report.executives.find((row: any) => row.staffId === ids.exec1);
    assert.equal(asha.name, "Asha Exec");
    assert.deepEqual([asha.leads, asha.won, asha.lost, asha.winRate], [2, 1, 1, 0.5]);
    assert.deepEqual([asha.followUps.due, asha.followUps.doneOnTime, asha.followUps.doneLate], [2, 1, 1]);
    const ravi = report.executives.find((row: any) => row.staffId === ids.exec2);
    assert.deepEqual(
      [ravi.leads, ravi.followUps.due, ravi.followUps.overdue, ravi.followUps.cancelled],
      [1, 2, 1, 1],
    );
    assert.ok(!JSON.stringify(report).includes("Secret"));
  });

  it("operations: tasks, budgets and expenses, incidents and resolution time", async () => {
    const report = expectOk(await api.get(`/admin/reports/operations?${NOV}`, sa.accessToken));
    assert.equal(report.tasks.due, 4);
    assert.equal(report.tasks.done, 2);
    assert.equal(report.tasks.doneOnTime, 1);
    assert.equal(report.tasks.overdue, 1);
    assert.equal(report.tasks.cancelled, 1);
    assert.equal(report.tasks.completionRate, 0.6667);
    assert.equal(report.budgets.projects, 1);
    assert.equal(report.budgets.budgetMinor, 150_000);
    assert.equal(report.budgets.expensesMinor, 160_000); // recorded expenses, any date; the void one is left out
    assert.equal(report.budgets.overBudget, 1);
    assert.equal(report.budgets.items[0].name, "Royal Wedding");
    assert.deepEqual(report.expenses.byCategory, [{ category: "DECOR", expenses: 1, amountMinor: 60_000 }]);
    const high = report.incidents.bySeverity.find((row: any) => row.severity === "HIGH");
    assert.equal(high.incidents, 2);
    assert.equal(high.meanHoursToResolve, 6);
    assert.equal(high.openNow, 1);
    assert.equal(
      report.incidents.bySeverity.find((row: any) => row.severity === "LOW").meanHoursToResolve,
      2,
    );
    assert.equal(report.incidents.total, 3);
    assert.ok(report.staffActivity, "Super Admin holds audit.read");
    assert.ok(!JSON.stringify(report).includes("Secret"));
  });

  it("scopes event and booking figures to the caller's cities and refuses areas outside their access", async () => {
    const token = cityReporter.accessToken;
    const bookings = expectOk(await api.get(`/admin/reports/bookings?${NOV}`, token));
    assert.equal(bookings.created.orders, 5); // Jaipur's orders only
    const events = expectOk(await api.get(`/admin/reports/events?${NOV}`, token));
    assert.deepEqual(
      events.items.map((row: any) => row.eventId),
      [ids.e1],
    );
    assert.equal(events.items[0].grossCapturedMinor, null, "no payments.read: no money");
    expectError(await api.get(`/admin/reports/bookings?${NOV}&eventId=${ids.e2}`, token), 404, "NOT_FOUND");
    expectError(await api.get(`/admin/reports/finance?${NOV}`, token), 403, "FORBIDDEN");
    expectError(await api.get(`/admin/reports/crm?${NOV}`, token), 403, "FORBIDDEN");
    expectError(await api.get(`/admin/reports/operations?${NOV}`, token), 403, "FORBIDDEN");
    const dashboard = expectOk(await api.get(`/admin/reports/dashboard?${NOV}`, token));
    assert.equal(dashboard.bookings.ordersCreated, 5);
    assert.equal(dashboard.finance, null);
    assert.equal(dashboard.crm, null);
    assert.equal(dashboard.operations, null);
    const access = expectOk(await api.get("/admin/reports/access", token));
    assert.deepEqual(access.exports, []);
    assert.deepEqual(access.events.map((row: any) => row.id).sort(), [ids.e1, ids.e3].sort());

    expectError(await api.get(`/admin/reports/dashboard?${NOV}`, nobody.accessToken), 403, "FORBIDDEN");
    const finance = expectOk(await api.get(`/admin/reports/finance?${NOV}`, financeReporter.accessToken));
    assert.equal(finance.gross.capturedMinor, 380_000);
    const full = expectOk(await api.get(`/admin/reports/dashboard?${NOV}`, financeReporter.accessToken));
    assert.equal(full.finance.capturedMinor, 380_000);
    assert.equal(full.crm.newLeads, 4);
    assert.equal(full.operations.tasksOverdue, 1);
    const ops = expectOk(await api.get(`/admin/reports/operations?${NOV}`, reader.accessToken));
    assert.equal(ops.staffActivity, null, "no audit.read: no staff activity");
  });

  it("exports CSV: no contact details, IST times, formula cells neutralised, audited", async () => {
    const bookings = await download(`bookings?${NOV}`, sa.accessToken);
    assert.equal(bookings.status, 200, bookings.text);
    assert.match(bookings.headers.get("content-type")!, /^text\/csv/);
    assert.match(bookings.headers.get("content-disposition")!, /lpe-bookings-2026-11-01-to-2026-11-30\.csv/);
    assert.equal(bookings.headers.get("cache-control"), "private, no-store");
    assert.ok(bookings.bom, "UTF-8 byte-order mark for spreadsheet apps");
    const rows = parseCsv(bookings.text);
    assert.equal(rows.length, 7);
    const header = rows[0]!;
    assert.ok(header.includes("Total (INR)"));
    const o2 = rows.find((row) => row[0] === ids.o2)!;
    assert.equal(o2[header.indexOf("Booked by staff")], "Super Admin");
    assert.equal(o2[header.indexOf("Created (IST)")], "2026-11-06 00:30");
    assert.equal(o2[header.indexOf("Total (INR)")], "1500.00");
    const o3 = rows.find((row) => row[0] === ids.o3)!;
    assert.equal(o3[header.indexOf("Confirmed (IST)")], "2026-11-07 11:35");
    const p1 = rows.find((row) => row[0] === ids.p1)!;
    assert.equal(p1[header.indexOf("Event")], "'=Pune Live");
    assert.ok(!/secret|@example\.test|\+91987/i.test(bookings.text), "no buyer names, e-mails or phones");

    const expenses = await download(`expenses?${NOV}`, sa.accessToken);
    assert.equal(expenses.status, 200, expenses.text);
    assert.ok(expenses.text.includes("'=SUM(A1)"));
    assert.ok(!expenses.text.includes("Secret"));

    for (const report of [
      "events",
      "payments",
      "tickets",
      "leads",
      "follow-ups",
      "tasks",
      "incidents",
      "staff-activity",
    ]) {
      const file = await download(`${report}?${NOV}`, sa.accessToken);
      assert.equal(file.status, 200, `${report}: ${file.text}`);
      assert.ok(!/secret|@example\.test|\+9198/i.test(file.text), `${report} has no contact details`);
    }
    const tickets = parseCsv((await download(`tickets?${NOV}`, sa.accessToken)).text);
    assert.equal(
      tickets.length - 1,
      await prisma.client.ticket.count({
        where: { issuedAt: { gte: at("2026-10-31T18:30:00Z"), lt: at("2026-11-30T18:30:00Z") } },
      }),
    );

    const audit = await prisma.client.adminAuditLog.findFirstOrThrow({
      where: { action: "report.exported", targetId: "bookings" },
      orderBy: { occurredAt: "desc" },
    });
    assert.equal(audit.permissionKey, "reports.export");
    assert.deepEqual(audit.after, {
      report: "bookings",
      from: "2026-11-01",
      to: "2026-11-30",
      eventId: null,
      rows: 6,
      amounts: true,
    });
  });

  it("export permissions: reports.export plus the area's read access, both scopes in the query", async () => {
    const city = await download(`bookings?${NOV}`, cityExporter.accessToken);
    assert.equal(city.status, 200, city.text);
    const rows = parseCsv(city.text);
    assert.equal(rows.length - 1, 5, "Jaipur only");
    assert.ok(!rows[0]!.includes("Total (INR)"), "no payments.read: no amounts");
    assert.equal((await download(`payments?${NOV}`, cityExporter.accessToken)).status, 403);
    assert.equal((await download(`leads?${NOV}`, cityExporter.accessToken)).status, 403);
    assert.equal((await download(`bookings?${NOV}&eventId=${ids.e2}`, cityExporter.accessToken)).status, 404);
    assert.equal((await download(`bookings?${NOV}`, reader.accessToken)).status, 403, "no reports.export");
    assert.equal((await download(`bookings?${NOV}`, nobody.accessToken)).status, 403);
    assert.equal((await download(`leads?${NOV}&eventId=${ids.e1}`, sa.accessToken)).status, 422);
    assert.equal((await download(`unknown?${NOV}`, sa.accessToken)).status, 422);
    const access = expectOk(await api.get("/admin/reports/access", cityExporter.accessToken));
    assert.deepEqual(access.exports, ["events", "bookings", "tickets"]);
  });

  it("handles a large dataset in SQL: 50,001 rows aggregate, stream in pages, and hit the export cap", async () => {
    await prisma.client.$executeRaw(Prisma.sql`
      INSERT INTO "admin_audit_logs" ("occurred_at", "actor_staff_id", "action", "target_type")
      SELECT TIMESTAMPTZ '2026-08-01 00:00:00+00' + (i * INTERVAL '40 seconds'), ${saId}::uuid, 'test.bulk', 'test'
      FROM generate_series(1, 50001) AS i`);
    const ops = expectOk(
      await api.get("/admin/reports/operations?from=2026-08-01&to=2026-08-31", sa.accessToken),
    );
    const sa1 = ops.staffActivity.staff.find((row: any) => row.staffId === saId);
    assert.equal(sa1.actions, 50_001);
    assert.deepEqual(ops.staffActivity.topActions[0], { action: "test.bulk", count: 50_001 });

    const capped = await download("staff-activity?from=2026-08-01&to=2026-08-31", sa.accessToken);
    assert.equal(capped.status, 422);
    assert.match(capped.text, /50,001 rows; one file holds at most 50,000/);

    // One IST day: more rows than one page, streamed by keyset without gaps or repeats.
    const expected = await prisma.client.adminAuditLog.count({
      where: {
        action: "test.bulk",
        occurredAt: { gte: at("2026-07-31T18:30:00Z"), lt: at("2026-08-01T18:30:00Z") },
      },
    });
    assert.ok(expected > 1_000, String(expected));
    const day = await download("staff-activity?from=2026-08-01&to=2026-08-01", sa.accessToken);
    assert.equal(day.status, 200, day.text);
    const rows = parseCsv(day.text).slice(1);
    assert.equal(rows.length, expected);
    const times = rows.map((row) => row[0]!);
    assert.deepEqual([...times].sort(), times, "ordered by time");
    assert.equal(day.headers.get("x-report-rows"), String(expected));
  });

  it("CSV helpers: quoting, formula guard and exact rupees", () => {
    assert.equal(csvCell('He said "hi", then left'), '"He said ""hi"", then left"');
    assert.equal(csvCell("=1+1"), "'=1+1");
    assert.equal(csvCell("+91 98"), "'+91 98");
    assert.equal(csvCell("@cmd"), "'@cmd");
    assert.equal(csvCell("-2"), "'-2");
    assert.equal(csvCell("line\nbreak"), '"line\nbreak"');
    assert.equal(csvCell(12), "12");
    assert.equal(csvCell(null), "");
    assert.equal(rupees(123_456n), "1234.56");
    assert.equal(rupees(5), "0.05");
    assert.equal(rupees(9_007_199_254_740_993n), "90071992547409.93");
  });
});

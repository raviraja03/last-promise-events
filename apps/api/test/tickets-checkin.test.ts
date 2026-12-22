import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";

import { createFirstSuperAdmin } from "../src/cli/super-admin.js";
import { PrismaService } from "../src/infrastructure/prisma/index.js";
import { PERMISSION_KEYS } from "../src/modules/rbac/index.js";
import { type RunningApp, startApp } from "./helpers.js";
import { startTestDatabase, type TestDatabase } from "./support/database.js";
import { freshIp, type Reply, signIn, StaffApi, StaffUser } from "./support/staff-api.js";

/**
 * Phase 8 (D26): issued tickets, QR codes and gate check-in against the real API, real migrations and an
 * in-memory PostgreSQL. Scenarios run in order and share state. Covers issuance, valid, invalid,
 * duplicate, concurrent and cancelled scans, reissue, undo, the gate window, event permissions and the
 * attendance reports.
 */

const PASSWORD = "a-long-test-password-1";
const REASON = "Ticketing test scenario";
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const QR = /^LPT1\.[A-Za-z0-9_-]{43}$/;

const sa = new StaffUser("sa@example.test", PASSWORD);
const gate = new StaffUser("gate@example.test", PASSWORD);
const reporter = new StaffUser("reporter@example.test", PASSWORD);
const reader = new StaffUser("reader@example.test", PASSWORD);

type Key = "jaipur" | "udaipur" | "live" | "later" | "lake" | "general" | "comp" | "laterType" | "lakeType";
const ids = {} as Record<Key, string>;
const roles: Record<string, string> = {};
let database: TestDatabase;
let running: RunningApp;
let api: StaffApi;
let prisma: PrismaService;
let counter = 0;

interface Paid {
  reference: string;
  token: string;
  orderId: string;
  tickets: { number: string; status: string; qr: { payload: string; svg: string } | null }[];
}
let first: Paid;

function expectError(reply: Reply, status: number, code: string, detail?: string): void {
  assert.equal(reply.status, status, JSON.stringify(reply.body));
  assert.equal(reply.body.error.code, code);
  if (detail) {
    const details = reply.body.error.details as { code?: string }[];
    assert.ok(
      details.some((entry) => entry.code === detail),
      JSON.stringify(reply.body.error),
    );
  }
}

function expectOk(reply: Reply, status = 200): Record<string, any> {
  assert.equal(reply.status, status, JSON.stringify(reply.body));
  return reply.body.data as Record<string, any>;
}

function nth<T>(list: readonly T[], index: number): T {
  const value = list[index];
  assert.ok(value !== undefined, `missing item ${index}`);
  return value;
}

async function request(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  const response = await fetch(`${api.baseUrl}/api/v1${path}`, {
    method,
    headers: {
      "X-Forwarded-For": freshIp(),
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, body: text ? (JSON.parse(text) as Record<string, any>) : {} };
}

const scan = (eventId: string, code: string, token = sa.accessToken, method = "SCAN") =>
  api.post(`/admin/check-in/events/${eventId}/scan`, { code, method }, token);

async function buyerTickets(reference: string, token: string) {
  return expectOk(
    await request("GET", `/public/bookings/${reference}/tickets`, undefined, { "X-Booking-Token": token }),
  );
}

/** A guest books and pays (through the fake gateway's signed webhook); returns the booking and tickets. */
async function bookAndPay(eventId: string, ticketTypeId: string, quantity: number): Promise<Paid> {
  counter += 1;
  const created = expectOk(
    await request(
      "POST",
      "/public/bookings",
      {
        eventId,
        buyer: {
          name: `Guest ${counter}`,
          email: `guest.${counter}@example.test`,
          phone: `+9197${10_000_000 + counter}`,
        },
        items: [{ ticketTypeId, quantity }],
      },
      { "Idempotency-Key": randomUUID() },
    ),
    201,
  );
  expectOk(
    await request("POST", `/dev/fake-gateway/orders/${created.checkout.providerOrderId}/pay`, {
      outcome: "captured",
    }),
  );
  const reference = created.booking.reference as string;
  const order = await prisma.client.ticketOrder.findUniqueOrThrow({ where: { reference } });
  const tickets = await buyerTickets(reference, created.accessToken);
  return { reference, token: created.accessToken, orderId: order.id, tickets: tickets.tickets };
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

async function onboard(user: StaffUser, roleKey: string, scope: { scopeType: string; scopeId: string }) {
  const reply = await api.post(
    "/admin/staff/invitations",
    { email: user.email, fullName: roleKey, reason: REASON, roleIds: [roles[roleKey]] },
    sa.accessToken,
  );
  const staffId = expectOk(reply, 201).staff.id as string;
  const token = await api.outboxToken(user.email, "staff-invitation");
  expectOk(await api.post("/admin/auth/invitations/accept", { token, password: user.password }));
  expectOk(
    await api.post(`/admin/staff/${staffId}/scopes`, { ...scope, reason: REASON }, sa.accessToken),
    201,
  );
  await signIn(api, user);
}

async function seed() {
  const db = prisma.client;
  const jaipur = await db.city.create({ data: { slug: "jaipur", name: "Jaipur", state: "Rajasthan" } });
  const udaipur = await db.city.create({ data: { slug: "udaipur", name: "Udaipur", state: "Rajasthan" } });
  const category = await db.eventCategory.create({ data: { slug: "concerts", name: "Concerts" } });
  const event = (slug: string, cityId: string, startsIn: number) =>
    db.catalogueEvent.create({
      data: {
        slug,
        title: slug,
        summary: "Test event",
        categoryId: category.id,
        cityId,
        status: "PUBLISHED",
        publishedAt: new Date(),
        startsAt: new Date(Date.now() + startsIn),
        endsAt: new Date(Date.now() + startsIn + 4 * HOUR),
      },
    });
  const type = (eventId: string, name: string, kind: string, priceMinor: number) =>
    db.ticketType.create({
      data: { eventId, name, kind, priceMinor: BigInt(priceMinor), capacity: 100, maxPerOrder: 10 },
    });
  const live = await event("live-tonight", jaipur.id, HOUR);
  const later = await event("next-week", jaipur.id, 2 * DAY);
  const lake = await event("lake-tonight", udaipur.id, HOUR);
  Object.assign(ids, {
    jaipur: jaipur.id,
    udaipur: udaipur.id,
    live: live.id,
    later: later.id,
    lake: lake.id,
    general: (await type(live.id, "General", "GENERAL", 50_000)).id,
    comp: (await type(live.id, "Guest list", "COMPLIMENTARY", 0)).id,
    laterType: (await type(later.id, "General", "GENERAL", 50_000)).id,
    lakeType: (await type(lake.id, "General", "GENERAL", 60_000)).id,
  });
}

describe("tickets, QR codes and check-in (Phase 8)", () => {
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
        PAYMENT_FAKE_WEBHOOK_SECRET: "test-only-fake-gateway-webhook-secret-0123456789",
        TICKET_QR_SECRET: "test-only-ticket-qr-secret-0123456789abcdefgh",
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
    await seed();
  });

  after(async () => {
    await running?.close();
    await database?.stop();
  });

  it("registers the Phase 8 permissions; the role templates still grant nothing (D9)", async () => {
    for (const key of [
      "tickets.read",
      "tickets.qr.view",
      "tickets.cancel",
      "checkin.scan",
      "checkin.undo",
      "checkin.read",
    ]) {
      assert.ok(PERMISSION_KEYS.includes(key), key);
    }
    assert.equal(await prisma.client.rbacRolePermission.count(), 0);
  });

  it("issues one ticket per seat when the payment is captured, with opaque QR codes", async () => {
    first = await bookAndPay(ids.live, ids.general, 3);
    assert.deepEqual(
      first.tickets.map((ticket) => ticket.number),
      [1, 2, 3].map((seat) => `${first.reference}-0${seat}`),
    );
    for (const ticket of first.tickets) {
      assert.equal(ticket.status, "VALID");
      assert.ok(ticket.qr);
      assert.match(ticket.qr.payload, QR);
      assert.match(ticket.qr.svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"[^>]*>.*<\/svg>$/);
      assert.doesNotMatch(ticket.qr.svg, /style=|<script/i);
      // No customer or event data in the code.
      assert.doesNotMatch(ticket.qr.payload, /guest|example|LPB-|[0-9a-f]{8}-[0-9a-f]{4}/i);
    }
    assert.equal(new Set(first.tickets.map((ticket) => ticket.qr?.payload)).size, 3);
    // Only the token's hash is stored, never the token.
    const rows = await prisma.client.ticket.findMany({ where: { orderId: first.orderId } });
    for (const row of rows) {
      assert.match(row.tokenHash, /^[0-9a-f]{64}$/);
      assert.ok(!JSON.stringify(row).includes(nth(first.tickets, 0).qr!.payload.slice(5)));
    }
    // Replaying the capture issues nothing more.
    const payment = await prisma.client.payment.findUniqueOrThrow({ where: { orderId: first.orderId } });
    expectOk(
      await request("POST", `/dev/fake-gateway/orders/${payment.providerOrderId}/pay`, {
        outcome: "captured",
      }),
    );
    assert.equal(await prisma.client.ticket.count({ where: { orderId: first.orderId } }), 3);
    // Only the buyer's token opens the tickets.
    expectError(await request("GET", `/public/bookings/${first.reference}/tickets`), 404, "NOT_FOUND");
  });

  it("issues no tickets for an unpaid booking", async () => {
    const created = expectOk(
      await request(
        "POST",
        "/public/bookings",
        {
          eventId: ids.live,
          buyer: { name: "Unpaid Buyer", email: "unpaid@example.test", phone: "+919811111111" },
          items: [{ ticketTypeId: ids.general, quantity: 2 }],
        },
        { "Idempotency-Key": randomUUID() },
      ),
      201,
    );
    const tickets = await buyerTickets(created.booking.reference, created.accessToken);
    assert.equal(tickets.status, "PENDING_PAYMENT");
    assert.deepEqual(tickets.tickets, []);
  });

  it("admits a valid ticket once and refuses the second scan as a duplicate", async () => {
    const payload = nth(first.tickets, 0).qr!.payload;
    const admitted = expectOk(await scan(ids.live, payload));
    assert.equal(admitted.result, "ADMITTED");
    assert.equal(admitted.admit, true);
    assert.equal(admitted.ticket.number, nth(first.tickets, 0).number);
    assert.equal(admitted.ticket.holderName, `Guest 1`);
    const again = expectOk(await scan(ids.live, payload));
    assert.equal(again.result, "DUPLICATE");
    assert.equal(again.admit, false);
    assert.equal(again.ticket.checkedInByName, "Super Admin");
    assert.ok(again.ticket.checkedInAt);
    // Typing the printed number works too, and is just as single-use.
    const typed = nth(first.tickets, 1).number.toLowerCase();
    assert.equal(expectOk(await scan(ids.live, typed, sa.accessToken, "MANUAL")).result, "ADMITTED");
    assert.equal(expectOk(await scan(ids.live, typed, sa.accessToken, "MANUAL")).result, "DUPLICATE");
  });

  it("refuses invalid and guessed codes and logs them", async () => {
    const before = await prisma.client.checkIn.count({ where: { result: "INVALID" } });
    // Tamper with a middle character: it always changes the decoded bytes. (Replacing the last character
    // with a fixed one was a no-op whenever the real code already ended in it, about 1 run in 64, D29.)
    const genuine = nth(first.tickets, 2).qr!.payload;
    const at = 12;
    const tampered = `${genuine.slice(0, at)}${genuine[at] === "A" ? "B" : "A"}${genuine.slice(at + 1)}`;
    assert.notEqual(tampered, genuine);
    for (const code of [
      "hello",
      "LPT1.short",
      `LPT1.${randomBytes(32).toString("base64url")}`,
      tampered,
      "LPB-00000000-01",
    ]) {
      const reply = expectOk(
        await scan(ids.live, code, sa.accessToken, code.startsWith("LPB") ? "MANUAL" : "SCAN"),
      );
      assert.equal(reply.result, "INVALID", code);
      assert.equal(reply.ticket, null);
    }
    assert.equal(await prisma.client.checkIn.count({ where: { result: "INVALID" } }), before + 5);
    expectError(await scan(ids.live, ""), 422, "VALIDATION_FAILED");
  });

  it("admits exactly once when several gates scan the same code at the same moment", async () => {
    const payload = nth(first.tickets, 2).qr!.payload;
    const replies = await Promise.all(Array.from({ length: 10 }, () => scan(ids.live, payload)));
    const results = replies.map((reply) => expectOk(reply).result as string);
    assert.equal(results.filter((result) => result === "ADMITTED").length, 1);
    assert.equal(results.filter((result) => result === "DUPLICATE").length, 9);
    const ticket = await prisma.client.ticket.findUniqueOrThrow({
      where: { number: nth(first.tickets, 2).number },
    });
    assert.equal(
      await prisma.client.checkIn.count({ where: { ticketId: ticket.id, result: "ADMITTED" } }),
      1,
    );
  });

  it("refuses tickets for another event without describing them, and outside the gate window", async () => {
    const lakeBooking = await bookAndPay(ids.lake, ids.lakeType, 1);
    const wrong = expectOk(await scan(ids.live, nth(lakeBooking.tickets, 0).qr!.payload));
    assert.equal(wrong.result, "WRONG_EVENT");
    assert.equal(wrong.ticket, null);
    // The same ticket at its own event is fine.
    assert.equal(expectOk(await scan(ids.lake, nth(lakeBooking.tickets, 0).qr!.payload)).result, "ADMITTED");

    const laterBooking = await bookAndPay(ids.later, ids.laterType, 1);
    assert.equal(
      expectOk(await scan(ids.later, nth(laterBooking.tickets, 0).qr!.payload)).result,
      "NOT_OPEN",
    );
    // An event that has ended is closed.
    await prisma.client.catalogueEvent.update({
      where: { id: ids.later },
      data: { startsAt: new Date(Date.now() - 6 * HOUR), endsAt: new Date(Date.now() - HOUR) },
    });
    assert.equal(expectOk(await scan(ids.later, nth(laterBooking.tickets, 0).qr!.payload)).result, "CLOSED");
    assert.equal(
      (await prisma.client.ticket.findFirstOrThrow({ where: { orderReference: laterBooking.reference } }))
        .status,
      "VALID",
    );
  });

  it("refuses cancelled tickets; a reissued ticket gets a new code and the old one stops working", async () => {
    const second = await bookAndPay(ids.live, ids.general, 2);
    const [toCancel, toReissue] = await prisma.client.ticket.findMany({
      where: { orderId: second.orderId },
      orderBy: { number: "asc" },
    });
    assert.ok(toCancel && toReissue);
    expectError(
      await api.post(
        `/admin/tickets/${toCancel.id}/cancel`,
        { reason: "Duplicate purchase", version: 99 },
        sa.accessToken,
      ),
      409,
      "CONFLICT",
      "STALE_VERSION",
    );
    const cancelled = expectOk(
      await api.post(
        `/admin/tickets/${toCancel.id}/cancel`,
        { reason: "Duplicate purchase", version: toCancel.version },
        sa.accessToken,
      ),
    );
    assert.equal(cancelled.status, "CANCELLED");
    const refused = expectOk(await scan(ids.live, nth(second.tickets, 0).qr!.payload));
    assert.equal(refused.result, "CANCELLED");
    assert.equal(refused.admit, false);
    expectError(
      await api.post(
        `/admin/tickets/${toCancel.id}/cancel`,
        { reason: "Again please", version: cancelled.version },
        sa.accessToken,
      ),
      409,
      "INVALID_TRANSITION",
    );
    expectError(await api.get(`/admin/tickets/${toCancel.id}/qr`, sa.accessToken), 409, "INVALID_TRANSITION");
    // The buyer's copy shows the cancellation and no code.
    const mine = await buyerTickets(second.reference, second.token);
    assert.equal(nth(mine.tickets as Paid["tickets"], 0).qr, null);

    const oldPayload = nth(second.tickets, 1).qr!.payload;
    const reissued = expectOk(
      await api.post(
        `/admin/tickets/${toReissue.id}/reissue`,
        { reason: "Buyer lost their phone", version: toReissue.version },
        sa.accessToken,
      ),
    );
    assert.equal(reissued.reissued, true);
    const fresh = expectOk(await api.get(`/admin/tickets/${toReissue.id}/qr`, sa.accessToken));
    assert.match(fresh.payload, QR);
    assert.notEqual(fresh.payload, oldPayload);
    assert.equal(expectOk(await scan(ids.live, oldPayload)).result, "INVALID");
    assert.equal(expectOk(await scan(ids.live, fresh.payload)).result, "ADMITTED");
  });

  it("undoes a mistaken admission, with a reason, so the ticket can be scanned again", async () => {
    const ticket = await prisma.client.ticket.findUniqueOrThrow({
      where: { number: nth(first.tickets, 0).number },
    });
    const entry = await prisma.client.checkIn.findFirstOrThrow({
      where: { ticketId: ticket.id, result: "ADMITTED" },
    });
    expectError(
      await api.post(`/admin/check-in/entries/${entry.id}/undo`, { reason: "x" }, sa.accessToken),
      422,
      "VALIDATION_FAILED",
    );
    expectOk(
      await api.post(
        `/admin/check-in/entries/${entry.id}/undo`,
        { reason: "Scanned the wrong guest" },
        sa.accessToken,
      ),
    );
    assert.equal(
      (await prisma.client.ticket.findUniqueOrThrow({ where: { id: ticket.id } })).status,
      "VALID",
    );
    expectError(
      await api.post(
        `/admin/check-in/entries/${entry.id}/undo`,
        { reason: "Scanned the wrong guest" },
        sa.accessToken,
      ),
      409,
      "INVALID_TRANSITION",
    );
    const refusal = await prisma.client.checkIn.findFirstOrThrow({ where: { result: "DUPLICATE" } });
    expectError(
      await api.post(
        `/admin/check-in/entries/${refusal.id}/undo`,
        { reason: "Not an admission" },
        sa.accessToken,
      ),
      409,
      "INVALID_TRANSITION",
    );
    assert.equal(expectOk(await scan(ids.live, nth(first.tickets, 0).qr!.payload)).result, "ADMITTED");
  });

  it("refuses to cancel a free booking whose tickets were used, and voids them when unused", async () => {
    const comp = expectOk(
      await api.post(
        "/admin/bookings",
        {
          eventId: ids.live,
          buyer: { name: "VIP Guest", email: "vip@example.test", phone: "+919822222222" },
          items: [{ ticketTypeId: ids.comp, quantity: 2 }],
          idempotencyKey: randomUUID(),
        },
        sa.accessToken,
      ),
      201,
    );
    assert.equal(comp.status, "CONFIRMED");
    assert.equal((comp.tickets as unknown[]).length, 2);
    const [used] = await prisma.client.ticket.findMany({
      where: { orderId: comp.id },
      orderBy: { number: "asc" },
    });
    assert.ok(used);
    assert.equal(expectOk(await scan(ids.live, used.number, sa.accessToken, "MANUAL")).result, "ADMITTED");
    expectError(
      await api.post(
        `/admin/bookings/${comp.id}/cancel`,
        { reason: "Guest cannot attend", version: comp.version },
        sa.accessToken,
      ),
      409,
      "CONFLICT",
      "TICKETS_USED",
    );
    // Nothing changed: the unused ticket is still valid.
    assert.equal(await prisma.client.ticket.count({ where: { orderId: comp.id, status: "VALID" } }), 1);

    const unused = expectOk(
      await api.post(
        "/admin/bookings",
        {
          eventId: ids.live,
          buyer: { name: "Plus One", email: "plus.one@example.test", phone: "+919833333333" },
          items: [{ ticketTypeId: ids.comp, quantity: 1 }],
          idempotencyKey: randomUUID(),
        },
        sa.accessToken,
      ),
      201,
    );
    expectOk(
      await api.post(
        `/admin/bookings/${unused.id}/cancel`,
        { reason: "Guest cannot attend", version: unused.version },
        sa.accessToken,
      ),
    );
    assert.equal(await prisma.client.ticket.count({ where: { orderId: unused.id, status: "CANCELLED" } }), 1);
  });

  it("limits gate staff to their event and keeps QR codes, cancellation and undo from them", async () => {
    await createRole("gate_staff", [{ permissionKey: "checkin.scan", scopeType: "EVENT" }]);
    await createRole("attendance", [
      { permissionKey: "checkin.read", scopeType: "CITY" },
      { permissionKey: "tickets.read", scopeType: "CITY" },
    ]);
    await createRole("ticket_reader", [{ permissionKey: "tickets.read", scopeType: "GLOBAL" }]);
    await onboard(gate, "gate_staff", { scopeType: "EVENT", scopeId: ids.live });
    await onboard(reporter, "attendance", { scopeType: "CITY", scopeId: ids.jaipur });
    await onboard(reader, "ticket_reader", { scopeType: "CITY", scopeId: ids.jaipur });

    const third = await bookAndPay(ids.live, ids.general, 1);
    const lakeBooking = await bookAndPay(ids.lake, ids.lakeType, 1);
    assert.equal(
      expectOk(await scan(ids.live, nth(third.tickets, 0).qr!.payload, gate.accessToken)).result,
      "ADMITTED",
    );
    expectError(
      await scan(ids.lake, nth(lakeBooking.tickets, 0).qr!.payload, gate.accessToken),
      404,
      "NOT_FOUND",
    );
    const events = expectOk(await api.get("/admin/check-in/events", gate.accessToken)) as unknown as {
      id: string;
      gate: string;
    }[];
    assert.deepEqual(
      events.map((event) => event.id),
      [ids.live],
    );
    assert.equal(nth(events, 0).gate, "OPEN");

    const ticket = await prisma.client.ticket.findFirstOrThrow({ where: { orderId: third.orderId } });
    const entry = await prisma.client.checkIn.findFirstOrThrow({
      where: { ticketId: ticket.id, result: "ADMITTED" },
    });
    expectError(await api.get("/admin/tickets", gate.accessToken), 403, "FORBIDDEN");
    expectError(await api.get(`/admin/tickets/${ticket.id}/qr`, gate.accessToken), 403, "FORBIDDEN");
    expectError(
      await api.post(
        `/admin/tickets/${ticket.id}/cancel`,
        { reason: "Not allowed", version: 1 },
        gate.accessToken,
      ),
      403,
      "FORBIDDEN",
    );
    expectError(
      await api.post(`/admin/check-in/entries/${entry.id}/undo`, { reason: "Not allowed" }, gate.accessToken),
      403,
      "FORBIDDEN",
    );
    expectError(
      await api.get(`/admin/check-in/events/${ids.live}/attendance`, gate.accessToken),
      403,
      "FORBIDDEN",
    );

    // tickets.read shows tickets but never their QR codes.
    expectOk(await api.get(`/admin/tickets/${ticket.id}`, reader.accessToken));
    expectError(await api.get(`/admin/tickets/${ticket.id}/qr`, reader.accessToken), 403, "FORBIDDEN");

    // City-scoped reporting: Jaipur only.
    expectOk(await api.get(`/admin/check-in/events/${ids.live}/attendance`, reporter.accessToken));
    expectError(
      await api.get(`/admin/check-in/events/${ids.lake}/attendance`, reporter.accessToken),
      404,
      "NOT_FOUND",
    );
    const listed = expectOk(
      await api.get("/admin/tickets?pageSize=100", reporter.accessToken),
    ) as unknown as { eventId: string }[];
    assert.ok(listed.length > 0 && listed.every((row) => row.eventId !== ids.lake));
    const lakeTicket = await prisma.client.ticket.findFirstOrThrow({ where: { eventId: ids.lake } });
    expectError(await api.get(`/admin/tickets/${lakeTicket.id}`, reporter.accessToken), 404, "NOT_FOUND");
    expectError(await scan(ids.live, "anything", reporter.accessToken), 403, "FORBIDDEN");
  });

  it("reports attendance and keeps a check-in log", async () => {
    const report = expectOk(await api.get(`/admin/check-in/events/${ids.live}/attendance`, sa.accessToken));
    const tickets = await prisma.client.ticket.findMany({ where: { eventId: ids.live } });
    const checkedIn = tickets.filter((ticket) => ticket.status === "CHECKED_IN").length;
    const cancelled = tickets.filter((ticket) => ticket.status === "CANCELLED").length;
    assert.equal(report.totals.checkedIn, checkedIn);
    assert.equal(report.totals.cancelled, cancelled);
    assert.equal(report.totals.issued, tickets.length - cancelled);
    assert.equal(report.totals.notArrived, report.totals.issued - checkedIn);
    assert.equal(
      (report.byHour as { count: number }[]).reduce((sum, row) => sum + row.count, 0),
      checkedIn,
    );
    assert.ok(report.scans.DUPLICATE >= 10);
    assert.ok(report.scans.INVALID >= 5);
    assert.ok((report.byStaff as { name: string }[]).some((row) => row.name === "gate_staff"));

    const log = expectOk(
      await api.get(`/admin/check-in/events/${ids.live}/log?result=WRONG_EVENT`, sa.accessToken),
    ) as unknown as {
      result: string;
      ticket: unknown;
    }[];
    assert.ok(log.length >= 1);
    assert.ok(log.every((row) => row.result === "WRONG_EVENT" && row.ticket === null));
    const reports = expectOk(await api.get("/admin/check-in/reports", sa.accessToken)) as unknown as {
      id: string;
    }[];
    assert.ok(reports.some((event) => event.id === ids.live));

    const actions = new Set(
      (await prisma.client.adminAuditLog.findMany({ select: { action: true } })).map((row) => row.action),
    );
    for (const action of ["ticket.cancelled", "ticket.reissued", "ticket.qr_viewed", "checkin.undone"]) {
      assert.ok(actions.has(action), action);
    }
    const audit = JSON.stringify(
      await prisma.client.adminAuditLog.findMany({
        where: { targetType: "ticket" },
        select: { before: true, after: true, reason: true },
      }),
    );
    assert.doesNotMatch(audit, /LPT1\.|tokenHash|[0-9a-f]{64}/);
  });
});

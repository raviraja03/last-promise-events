import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";

import { createFirstSuperAdmin } from "../src/cli/super-admin.js";
import { PrismaService } from "../src/infrastructure/prisma/index.js";
import { FakePaymentProvider } from "../src/modules/payments/fake-gateway.provider.js";
import { PERMISSION_KEYS } from "../src/modules/rbac/index.js";
import { type RunningApp, startApp } from "./helpers.js";
import { startTestDatabase, type TestDatabase } from "./support/database.js";
import { freshIp, type Reply, signIn, StaffApi, StaffUser } from "./support/staff-api.js";

/**
 * Phase 7 (D25): bookings, inventory holds and the fake payment gateway against the real API, real
 * migrations and an in-memory PostgreSQL. Scenarios run in order and share state. Covers overselling,
 * concurrent and duplicate requests, hold expiry, cancellation, signed and duplicate webhooks, failed and
 * late payments, reconciliation, permissions and scopes.
 */

const PASSWORD = "a-long-test-password-1";
const REASON = "Booking test scenario";
const WEBHOOK_SECRET = "test-only-fake-gateway-webhook-secret-0123456789";
const DAY = 86_400_000;

const sa = new StaffUser("sa@example.test", PASSWORD);
const boxOffice = new StaffUser("box-office@example.test", PASSWORD);
const finance = new StaffUser("finance@example.test", PASSWORD);

type Key =
  | "jaipur"
  | "udaipur"
  | "jaipurEvent"
  | "udaipurEvent"
  | "draftEvent"
  | "scarce"
  | "general"
  | "group"
  | "comp"
  | "single"
  | "lake"
  | "draftTicket"
  | "first"
  | "firstToken"
  | "firstGatewayOrder"
  | "rebook"
  | "rebookToken";
const ids = {} as Record<Key, string>;
const roles: Record<string, string> = {};
let scarceOrders: string[] = [];
let scarceTokens: string[] = [];

/** list[index], which must exist. */
function nth<T>(list: readonly T[], index: number): T {
  const value = list[index];
  assert.ok(value !== undefined, `missing item ${index}`);
  return value;
}
let database: TestDatabase;
let running: RunningApp;
let api: StaffApi;
let prisma: PrismaService;
let fake: FakePaymentProvider;
let buyerCounter = 0;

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

async function request(
  method: string,
  path: string,
  options: { body?: unknown; headers?: Record<string, string>; raw?: string } = {},
): Promise<Reply> {
  const headers: Record<string, string> = { "X-Forwarded-For": freshIp(), ...options.headers };
  const body = options.raw ?? (options.body === undefined ? undefined : JSON.stringify(options.body));
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const response = await fetch(`${api.baseUrl}/api/v1${path}`, { method, headers, body });
  const text = await response.text();
  return { status: response.status, body: text ? (JSON.parse(text) as Record<string, any>) : {} };
}

function buyer(label = "buyer") {
  buyerCounter += 1;
  return {
    name: `Guest ${label} ${buyerCounter}`,
    email: `${label}.${buyerCounter}@example.test`,
    phone: `+9198${String(10_000_000 + buyerCounter)}`,
  };
}

const book = (body: unknown, key: string | null = randomUUID()) =>
  request("POST", "/public/bookings", { body, headers: key ? { "Idempotency-Key": key } : {} });
const view = (reference: string, token?: string) =>
  request("GET", `/public/bookings/${reference}`, { headers: token ? { "X-Booking-Token": token } : {} });
const pay = (providerOrderId: string, body: Record<string, unknown>) =>
  request("POST", `/dev/fake-gateway/orders/${providerOrderId}/pay`, { body });
const deliver = (raw: string, signature: string) =>
  request("POST", "/webhooks/fake-gateway", { raw, headers: { "x-fake-gateway-signature": signature } });

async function counts(ticketTypeId: string) {
  const row = await prisma.client.ticketType.findUniqueOrThrow({ where: { id: ticketTypeId } });
  return { held: row.heldCount, sold: row.soldCount, capacity: row.capacity };
}

async function orderOf(reference: string) {
  return prisma.client.ticketOrder.findUniqueOrThrow({ where: { reference }, include: { holds: true } });
}

/** Books one ticket of a type for a fresh buyer; returns the public result. */
async function bookOne(eventId: string, ticketTypeId: string, quantity = 1) {
  return expectOk(await book({ eventId, buyer: buyer(), items: [{ ticketTypeId, quantity }] }), 201);
}

async function overdue(reference: string) {
  await prisma.client.ticketOrder.update({
    where: { reference },
    data: { holdExpiresAt: new Date(Date.now() - 1000) },
  });
}

async function createRole(key: string, grants: { permissionKey: string; scopeType: string }[]) {
  const created = expectOk(
    await api.post("/admin/roles", { key, name: key.replace(/_/g, " "), reason: REASON }, sa.accessToken),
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

async function onboard(user: StaffUser, fullName: string, roleKey: string, cityScope?: string) {
  const reply = await api.post(
    "/admin/staff/invitations",
    { email: user.email, fullName, reason: REASON, roleIds: [roles[roleKey]] },
    sa.accessToken,
  );
  const staffId = expectOk(reply, 201).staff.id as string;
  const token = await api.outboxToken(user.email, "staff-invitation");
  expectOk(await api.post("/admin/auth/invitations/accept", { token, password: user.password }));
  if (cityScope) {
    expectOk(
      await api.post(
        `/admin/staff/${staffId}/scopes`,
        { scopeType: "CITY", scopeId: cityScope, reason: REASON },
        sa.accessToken,
      ),
      201,
    );
  }
  await signIn(api, user);
}

/** A city, a category, two published events (Jaipur, Udaipur) and a draft, written directly. */
async function seedCatalogue() {
  const db = prisma.client;
  const jaipur = await db.city.create({ data: { slug: "jaipur", name: "Jaipur", state: "Rajasthan" } });
  const udaipur = await db.city.create({ data: { slug: "udaipur", name: "Udaipur", state: "Rajasthan" } });
  const category = await db.eventCategory.create({ data: { slug: "concerts", name: "Concerts" } });
  const event = (slug: string, cityId: string, status = "PUBLISHED") =>
    db.catalogueEvent.create({
      data: {
        slug,
        title: slug.replace(/-/g, " "),
        summary: "Test event",
        categoryId: category.id,
        cityId,
        status,
        startsAt: new Date(Date.now() + 30 * DAY),
        endsAt: new Date(Date.now() + 30 * DAY + 4 * 3_600_000),
        publishedAt: status === "PUBLISHED" ? new Date() : null,
      },
    });
  const ticket = (
    eventId: string,
    name: string,
    kind: string,
    priceMinor: number,
    capacity: number,
    max = 4,
  ) =>
    db.ticketType.create({
      data: { eventId, name, kind, priceMinor: BigInt(priceMinor), capacity, maxPerOrder: max },
    });
  const jaipurEvent = await event("jaipur-night", jaipur.id);
  const udaipurEvent = await event("udaipur-lake", udaipur.id);
  const draft = await event("draft-show", jaipur.id, "DRAFT");
  ids.jaipur = jaipur.id;
  ids.udaipur = udaipur.id;
  ids.jaipurEvent = jaipurEvent.id;
  ids.udaipurEvent = udaipurEvent.id;
  ids.draftEvent = draft.id;
  ids.scarce = (await ticket(jaipurEvent.id, "Front row", "VIP", 250_000, 4, 2)).id;
  ids.general = (await ticket(jaipurEvent.id, "General", "GENERAL", 50_000, 100, 20)).id;
  ids.group = (await ticket(jaipurEvent.id, "Group", "GROUP", 40_000, 100, 10)).id;
  ids.comp = (await ticket(jaipurEvent.id, "Guest list", "COMPLIMENTARY", 0, 10, 4)).id;
  ids.single = (await ticket(jaipurEvent.id, "Last seat", "VIP", 300_000, 1, 1)).id;
  ids.lake = (await ticket(udaipurEvent.id, "Lakeside", "GENERAL", 75_000, 50, 10)).id;
  ids.draftTicket = (await ticket(draft.id, "Draft", "GENERAL", 10_000, 10)).id;
}

describe("bookings, holds and the fake payment gateway (Phase 7)", () => {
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
        PAYMENT_FAKE_WEBHOOK_SECRET: WEBHOOK_SECRET,
        BOOKING_SWEEP_INTERVAL_SECONDS: "0",
      },
    });
    api = new StaffApi(running.baseUrl);
    prisma = running.app.get(PrismaService);
    fake = running.app.get(FakePaymentProvider);
    await createFirstSuperAdmin(prisma.client, {
      email: sa.email,
      fullName: "Super Admin",
      password: sa.password,
    });
    await signIn(api, sa);
    await seedCatalogue();
  });

  after(async () => {
    await running?.close();
    await database?.stop();
  });

  it("registers the Phase 7 permissions; the role templates still grant nothing (D9)", async () => {
    for (const key of [
      "bookings.read",
      "bookings.create",
      "bookings.manage",
      "payments.read",
      "payments.reconcile",
    ]) {
      assert.ok(PERMISSION_KEYS.includes(key), key);
    }
    assert.equal(await prisma.client.rbacPermission.count(), PERMISSION_KEYS.length);
    assert.equal(await prisma.client.rbacRolePermission.count(), 0);
  });

  it("validates guest bookings: Idempotency-Key, event, ticket types, limits and complimentary tickets", async () => {
    const base = {
      eventId: ids.jaipurEvent,
      buyer: buyer(),
      items: [{ ticketTypeId: ids.general, quantity: 2 }],
    };
    expectError(await book(base, null), 400, "IDEMPOTENCY_KEY_REQUIRED");
    expectError(await book(base, "short"), 400, "IDEMPOTENCY_KEY_REQUIRED");
    expectError(
      await book({
        ...base,
        eventId: ids.draftEvent,
        items: [{ ticketTypeId: ids.draftTicket, quantity: 1 }],
      }),
      404,
      "NOT_FOUND",
    );
    expectError(
      await book({ ...base, items: [{ ticketTypeId: ids.lake, quantity: 1 }] }),
      422,
      "VALIDATION_FAILED",
      "items.0.ticketTypeId",
    );
    expectError(
      await book({ ...base, items: [{ ticketTypeId: ids.scarce, quantity: 3 }] }),
      422,
      "VALIDATION_FAILED",
      "items.0.quantity",
    );
    expectError(
      await book({ ...base, items: [{ ticketTypeId: ids.comp, quantity: 1 }] }),
      422,
      "VALIDATION_FAILED",
      "items.0.ticketTypeId",
    );
    expectError(
      await book({
        ...base,
        items: [
          { ticketTypeId: ids.general, quantity: 1 },
          { ticketTypeId: ids.general, quantity: 1 },
        ],
      }),
      422,
      "VALIDATION_FAILED",
      "items.1.ticketTypeId",
    );
    // At most 20 tickets per booking (D25.3), across ticket types.
    expectError(
      await book({
        ...base,
        items: [
          { ticketTypeId: ids.general, quantity: 15 },
          { ticketTypeId: ids.group, quantity: 6 },
        ],
      }),
      422,
      "VALIDATION_FAILED",
      "items",
    );
    expectError(await book({ ...base, buyer: { ...base.buyer, phone: "12" } }), 422, "VALIDATION_FAILED");
    assert.equal(await prisma.client.ticketOrder.count(), 0);
    assert.deepEqual(await counts(ids.general), { held: 0, sold: 0, capacity: 100 });
  });

  it("holds seats for a guest, replays the same Idempotency-Key and refuses a reused one", async () => {
    const who = buyer("first");
    const body = {
      eventId: ids.jaipurEvent,
      buyer: { ...who, email: who.email.toUpperCase() },
      items: [
        { ticketTypeId: ids.general, quantity: 2 },
        { ticketTypeId: ids.group, quantity: 1 },
      ],
    };
    const key = randomUUID();
    const created = expectOk(await book(body, key), 201);
    const booking = created.booking;
    assert.match(booking.reference, /^LPB-[0-9A-HJKMNP-TV-Z]{8}$/);
    assert.equal(booking.status, "PENDING_PAYMENT");
    assert.equal(booking.ticketCount, 3);
    assert.equal(booking.subtotalMinor, 140_000);
    assert.equal(booking.feeMinor, 0);
    assert.equal(booking.taxMinor, 0);
    assert.equal(booking.totalMinor, 140_000);
    assert.equal(booking.pricingProvisional, true);
    const holdMs = new Date(booking.holdExpiresAt).getTime() - Date.now();
    assert.ok(holdMs > 9 * 60_000 && holdMs <= 10 * 60_000, `hold ${holdMs}`);
    assert.match(created.accessToken, /^lpbk_[A-Za-z0-9_-]{43}$/);
    assert.equal(created.replayed, false);
    assert.equal(created.checkout.provider, "fake");
    assert.equal(created.checkout.amountMinor, 140_000);
    assert.match(created.checkout.providerOrderId, /^fake_order_/);
    assert.deepEqual(await counts(ids.general), { held: 2, sold: 0, capacity: 100 });
    assert.deepEqual(await counts(ids.group), { held: 1, sold: 0, capacity: 100 });
    const stored = await orderOf(booking.reference);
    assert.equal(stored.buyerEmailNormalized, who.email);
    assert.equal(stored.channel, "WEB");
    assert.equal(stored.holds.length, 2);
    assert.ok(stored.holds.every((hold) => hold.status === "ACTIVE"));

    // The same key and request: the same booking, no second hold (a retried or double-clicked submit).
    const replay = expectOk(await book(body, key), 201);
    assert.equal(replay.booking.reference, booking.reference);
    assert.equal(replay.replayed, true);
    assert.equal(replay.accessToken, created.accessToken);
    assert.equal(replay.checkout.providerOrderId, created.checkout.providerOrderId);
    assert.deepEqual(await counts(ids.general), { held: 2, sold: 0, capacity: 100 });
    // The same key with another request is refused.
    expectError(
      await book({ ...body, items: [{ ticketTypeId: ids.general, quantity: 1 }] }, key),
      409,
      "CONFLICT",
      "IDEMPOTENCY_KEY_REUSED",
    );
    // One open booking per buyer per event, matched by e-mail or by phone.
    expectError(
      await book({ ...body, items: [{ ticketTypeId: ids.general, quantity: 1 }] }),
      409,
      "CONFLICT",
      "ACTIVE_BOOKING_EXISTS",
    );
    expectError(
      await book({
        ...body,
        buyer: { ...buyer(), phone: who.phone },
        items: [{ ticketTypeId: ids.general, quantity: 1 }],
      }),
      409,
      "CONFLICT",
      "ACTIVE_BOOKING_EXISTS",
    );
    // Another event is fine.
    expectOk(
      await book({ eventId: ids.udaipurEvent, buyer: who, items: [{ ticketTypeId: ids.lake, quantity: 1 }] }),
      201,
    );

    // Buyers read their booking with its token only; a wrong token looks like an unknown reference.
    expectError(await view(booking.reference), 404, "NOT_FOUND");
    expectError(await view(booking.reference, `lpbk_${"A".repeat(43)}`), 404, "NOT_FOUND");
    expectError(await view("LPB-00000000", created.accessToken), 404, "NOT_FOUND");
    const seen = expectOk(await view(booking.reference.toLowerCase(), created.accessToken));
    assert.equal(seen.status, "PENDING_PAYMENT");
    assert.equal(seen.items.length, 2);
    assert.equal(seen.event.id, ids.jaipurEvent);
    assert.equal(seen.id, undefined);
    ids.first = booking.reference;
    ids.firstToken = created.accessToken;
    ids.firstGatewayOrder = created.checkout.providerOrderId;
  });

  it("never oversells: parallel bookings for the last seats get exactly the seats there are", async () => {
    const attempts = await Promise.all(
      Array.from({ length: 8 }, () =>
        book({
          eventId: ids.jaipurEvent,
          buyer: buyer("rush"),
          items: [{ ticketTypeId: ids.scarce, quantity: 1 }],
        }),
      ),
    );
    const won = attempts.filter((reply) => reply.status === 201);
    const lost = attempts.filter((reply) => reply.status !== 201);
    assert.equal(won.length, 4);
    for (const reply of lost) expectError(reply, 409, "SOLD_OUT", "items.0.quantity");
    assert.deepEqual(await counts(ids.scarce), { held: 4, sold: 0, capacity: 4 });
    scarceOrders = won.map((reply) => reply.body.data.booking.reference as string);
    scarceTokens = won.map((reply) => reply.body.data.accessToken as string);

    // Parallel replays of one key make one booking.
    const key = randomUUID();
    const body = {
      eventId: ids.jaipurEvent,
      buyer: buyer("double"),
      items: [{ ticketTypeId: ids.general, quantity: 1 }],
    };
    const replays = await Promise.all([book(body, key), book(body, key), book(body, key)]);
    const references = new Set(replays.map((reply) => expectOk(reply, 201).booking.reference as string));
    assert.equal(references.size, 1);
    assert.equal(
      await prisma.client.ticketOrder.count({ where: { buyerEmailNormalized: body.buyer.email } }),
      1,
    );
  });

  it("enforces the inventory CHECK in the database and guards capacity edits", async () => {
    await assert.rejects(
      prisma.client.ticketType.update({ where: { id: ids.scarce }, data: { heldCount: 5 } }),
      /ticket_types_inventory_check|check constraint/i,
    );
    expectError(
      await api.call("PATCH", `/admin/events/${ids.jaipurEvent}/ticket-types/${ids.scarce}`, {
        body: { capacity: 3 },
        token: sa.accessToken,
      }),
      422,
      "VALIDATION_FAILED",
      "capacity",
    );
    const listed = expectOk(await api.get(`/admin/events/${ids.jaipurEvent}`, sa.accessToken));
    const scarce = (listed.ticketTypes as { id: string; heldCount: number; available: number }[]).find(
      (type) => type.id === ids.scarce,
    );
    assert.equal(scarce?.heldCount, 4);
    assert.equal(scarce?.available, 0);
  });

  it("confirms a booking only on a verified gateway webhook", async () => {
    const before = await counts(ids.general);
    // The browser cannot confirm anything: there is no such route, and an unsigned webhook is refused.
    const forged = JSON.stringify({
      id: "evt_forged",
      event: "payment.captured",
      payload: {
        payment: {
          id: "pay_forged",
          order_id: ids.firstGatewayOrder,
          amount: 140_000,
          currency: "INR",
          status: "captured",
        },
      },
    });
    expectError(await deliver(forged, "0".repeat(64)), 400, "BAD_REQUEST");
    expectError(await request("POST", "/webhooks/fake-gateway", { raw: forged }), 400, "BAD_REQUEST");
    assert.equal(await prisma.client.paymentEvent.count(), 0);
    assert.equal((await orderOf(ids.first)).status, "PENDING_PAYMENT");

    const paid = expectOk(await pay(ids.firstGatewayOrder, { outcome: "captured", method: "upi" }));
    assert.equal(paid.outcome, "APPLIED");
    const order = await orderOf(ids.first);
    assert.equal(order.status, "CONFIRMED");
    assert.ok(order.confirmedAt);
    assert.ok(order.holds.every((hold) => hold.status === "CONVERTED" && hold.closedAt));
    assert.deepEqual(await counts(ids.general), {
      held: before.held - 2,
      sold: before.sold + 2,
      capacity: 100,
    });
    const payment = await prisma.client.payment.findUniqueOrThrow({ where: { orderId: order.id } });
    assert.equal(payment.status, "CAPTURED");
    assert.equal(payment.providerPaymentId, paid.providerPaymentId);
    const seen = expectOk(await view(ids.first, ids.firstToken));
    assert.equal(seen.status, "CONFIRMED");
    assert.equal(seen.holdExpiresAt, null);
    // Paid bookings cannot be cancelled until refunds exist (D11).
    expectError(
      await request("POST", `/public/bookings/${ids.first}/cancel`, {
        headers: { "X-Booking-Token": ids.firstToken },
      }),
      409,
      "CONFLICT",
      "REFUND_REQUIRED",
    );
    // No card data is stored: the event payload keeps IDs, amounts and status only.
    const event = await prisma.client.paymentEvent.findFirstOrThrow({
      where: { providerOrderId: ids.firstGatewayOrder },
    });
    assert.deepEqual(Object.keys(event.payload as object).sort(), [
      "amountMinor",
      "currency",
      "errorCode",
      "errorDescription",
      "method",
      "providerOrderId",
      "providerPaymentId",
      "type",
    ]);
  });

  it("applies a duplicate webhook once", async () => {
    const created = await bookOne(ids.jaipurEvent, ids.general, 1);
    const simulated = fake.simulatePayment(created.checkout.providerOrderId, { outcome: "captured" });
    assert.ok(simulated);
    const first = expectOk(await deliver(simulated.body, simulated.signature));
    assert.deepEqual([first.duplicate, first.outcome], [false, "APPLIED"]);
    const again = await Promise.all([
      deliver(simulated.body, simulated.signature),
      deliver(simulated.body, simulated.signature),
    ]);
    for (const reply of again) assert.equal(expectOk(reply).duplicate, true);
    const order = await orderOf(created.booking.reference);
    assert.equal(order.status, "CONFIRMED");
    assert.equal(await prisma.client.ticketOrderStatusHistory.count({ where: { orderId: order.id } }), 2);
    assert.equal(
      await prisma.client.paymentAttempt.count({ where: { providerPaymentId: simulated.providerPaymentId } }),
      1,
    );
    assert.equal(
      await prisma.client.adminAuditLog.count({ where: { action: "booking.confirmed", targetId: order.id } }),
      1,
    );
  });

  it("records a failed payment, keeps the hold, and confirms a later successful retry", async () => {
    const created = await bookOne(ids.jaipurEvent, ids.general, 2);
    const gatewayOrder = created.checkout.providerOrderId as string;
    expectOk(await pay(gatewayOrder, { outcome: "failed" }));
    let order = await orderOf(created.booking.reference);
    assert.equal(order.status, "PAYMENT_FAILED");
    assert.ok(order.holds.every((hold) => hold.status === "ACTIVE"));
    // A retry uses the same gateway order.
    const retry = expectOk(
      await request("POST", `/public/bookings/${created.booking.reference}/checkout`, {
        headers: { "X-Booking-Token": created.accessToken },
      }),
    );
    assert.equal(retry.providerOrderId, gatewayOrder);
    expectOk(await pay(gatewayOrder, { outcome: "captured" }));
    order = await orderOf(created.booking.reference);
    assert.equal(order.status, "CONFIRMED");
    const attempts = await prisma.client.paymentAttempt.findMany({
      where: { payment: { orderId: order.id } },
    });
    assert.deepEqual(attempts.map((attempt) => attempt.status).sort(), ["CAPTURED", "FAILED"]);
    // The payments list counts each payment's own attempts (per page, D29).
    const listed = expectOk(
      await api.get(`/admin/payments?q=${created.booking.reference}`, sa.accessToken),
    ) as unknown as { orderReference: string; attemptCount: number }[];
    assert.equal(listed.length, 1);
    assert.equal(listed[0]!.attemptCount, attempts.length);
    // Searching bookings by reference finds that booking only: the reference's digits are not a
    // phone search (Phase 12 E2E defect UAT-D1).
    const other = await bookOne(ids.jaipurEvent, ids.general, 1);
    const found = expectOk(
      await api.get(`/admin/bookings?q=${created.booking.reference}`, sa.accessToken),
    ) as unknown as { reference: string }[];
    assert.deepEqual(
      found.map((row) => row.reference),
      [created.booking.reference],
      `not ${other.booking.reference}`,
    );
    // A late failure event for a confirmed booking changes nothing.
    expectOk(await pay(gatewayOrder, { outcome: "failed" }));
    assert.equal((await orderOf(created.booking.reference)).status, "CONFIRMED");
  });

  it("opens a reconciliation issue for an amount mismatch and leaves the booking unpaid", async () => {
    const created = await bookOne(ids.jaipurEvent, ids.general, 1);
    expectOk(await pay(created.checkout.providerOrderId, { outcome: "captured", amountMinor: 100 }));
    assert.equal((await orderOf(created.booking.reference)).status, "PENDING_PAYMENT");
    const issue = await prisma.client.reconciliationIssue.findFirstOrThrow({
      where: { kind: "AMOUNT_MISMATCH" },
    });
    assert.equal(issue.orderReference, created.booking.reference);
    assert.equal(issue.status, "OPEN");
  });

  it("expires overdue holds, releases their seats and lets the buyer book again", async () => {
    const first = nth(scarceOrders, 0);
    const second = nth(scarceOrders, 1);
    const secondToken = nth(scarceTokens, 1);
    await overdue(first);
    await overdue(second);
    // Staff "expire now" (the sweeper does the same every minute).
    expectOk(await api.post("/admin/bookings/expire-holds", {}, sa.accessToken));
    const expired = await orderOf(first);
    assert.equal(expired.status, "EXPIRED");
    assert.ok(expired.expiredAt);
    assert.ok(expired.holds.every((hold) => hold.status === "EXPIRED"));
    assert.deepEqual(await counts(ids.scarce), { held: 2, sold: 0, capacity: 4 });
    const seen = expectOk(await view(second, secondToken));
    assert.equal(seen.status, "EXPIRED");
    // A checkout for an expired booking is refused.
    expectError(
      await request("POST", `/public/bookings/${second}/checkout`, {
        headers: { "X-Booking-Token": secondToken },
      }),
      409,
      "INVALID_TRANSITION",
    );
    // A read expires an overdue hold too (lazy expiry), before the sweeper gets to it.
    const third = nth(scarceOrders, 2);
    const thirdToken = nth(scarceTokens, 2);
    await overdue(third);
    assert.equal(expectOk(await view(third, thirdToken)).status, "EXPIRED");
    assert.deepEqual(await counts(ids.scarce), { held: 1, sold: 0, capacity: 4 });

    // The same buyer may book again at once: their overdue hold is expired first.
    const again = await orderOf(nth(scarceOrders, 3));
    await overdue(again.reference);
    const rebook = expectOk(
      await book({
        eventId: ids.jaipurEvent,
        buyer: { name: again.buyerName, email: again.buyerEmail, phone: again.buyerPhone },
        items: [{ ticketTypeId: ids.scarce, quantity: 2 }],
      }),
      201,
    );
    assert.equal((await orderOf(again.reference)).status, "EXPIRED");
    assert.deepEqual(await counts(ids.scarce), { held: 2, sold: 0, capacity: 4 });
    ids.rebook = rebook.booking.reference;
    ids.rebookToken = rebook.accessToken;
  });

  it("handles a capture after expiry: confirmed while seats are free, a refund issue when they are gone", async () => {
    // Seats still free: confirmed late.
    const late = await bookOne(ids.udaipurEvent, ids.lake, 2);
    await overdue(late.booking.reference);
    expectOk(await api.post("/admin/bookings/expire-holds", {}, sa.accessToken));
    assert.deepEqual(await counts(ids.lake), { held: 1, sold: 0, capacity: 50 });
    expectOk(await pay(late.checkout.providerOrderId, { outcome: "captured" }));
    const lateOrder = await orderOf(late.booking.reference);
    assert.equal(lateOrder.status, "CONFIRMED");
    assert.equal(lateOrder.expiredAt, null);
    assert.deepEqual(await counts(ids.lake), { held: 1, sold: 2, capacity: 50 });

    // The last seat went to someone else: money taken, nothing to give.
    const loser = await bookOne(ids.jaipurEvent, ids.single);
    await overdue(loser.booking.reference);
    expectOk(await api.post("/admin/bookings/expire-holds", {}, sa.accessToken));
    const winner = await bookOne(ids.jaipurEvent, ids.single);
    expectOk(await pay(winner.checkout.providerOrderId, { outcome: "captured" }));
    expectOk(await pay(loser.checkout.providerOrderId, { outcome: "captured" }));
    assert.equal((await orderOf(loser.booking.reference)).status, "PAID_UNFULFILLABLE");
    assert.equal((await orderOf(winner.booking.reference)).status, "CONFIRMED");
    assert.deepEqual(await counts(ids.single), { held: 0, sold: 1, capacity: 1 });
    const issue = await prisma.client.reconciliationIssue.findFirstOrThrow({
      where: { kind: "UNFULFILLABLE_CAPTURE" },
    });
    assert.equal(issue.orderReference, loser.booking.reference);
  });

  it("cancels an unpaid booking, releases its seats, and flags a capture that arrives afterwards", async () => {
    const before = await counts(ids.scarce);
    const cancelled = expectOk(
      await request("POST", `/public/bookings/${ids.rebook}/cancel`, {
        headers: { "X-Booking-Token": ids.rebookToken },
      }),
    );
    assert.equal(cancelled.status, "CANCELLED");
    assert.deepEqual(await counts(ids.scarce), { held: before.held - 2, sold: 0, capacity: 4 });
    expectError(
      await request("POST", `/public/bookings/${ids.rebook}/cancel`, {
        headers: { "X-Booking-Token": ids.rebookToken },
      }),
      409,
      "INVALID_TRANSITION",
    );
    expectError(await request("POST", `/public/bookings/${ids.rebook}/cancel`), 404, "NOT_FOUND");
    const payment = await prisma.client.payment.findFirstOrThrow({ where: { orderReference: ids.rebook } });
    expectOk(await pay(payment.providerOrderId, { outcome: "captured" }));
    assert.equal((await orderOf(ids.rebook)).status, "CANCELLED");
    const issue = await prisma.client.reconciliationIssue.findFirstOrThrow({
      where: { kind: "CAPTURE_ON_CLOSED_ORDER" },
    });
    assert.equal(issue.orderReference, ids.rebook);
    assert.deepEqual(await counts(ids.scarce), { held: before.held - 2, sold: 0, capacity: 4 });
  });

  it("reconciles a payment whose webhook was lost", async () => {
    const created = await bookOne(ids.jaipurEvent, ids.general, 1);
    const lost = expectOk(
      await pay(created.checkout.providerOrderId, { outcome: "captured", deliver: false }),
    );
    assert.equal(lost.delivered, false);
    assert.equal((await orderOf(created.booking.reference)).status, "PENDING_PAYMENT");
    const run = expectOk(await api.post("/admin/payments/reconciliation/run", {}, sa.accessToken));
    assert.equal(run.applied, 1);
    assert.equal(run.provider, "fake");
    assert.equal((await orderOf(created.booking.reference)).status, "CONFIRMED");
    const rerun = expectOk(await api.post("/admin/payments/reconciliation/run", {}, sa.accessToken));
    assert.equal(rerun.applied, 0);
    const event = await prisma.client.paymentEvent.findFirstOrThrow({
      where: { providerOrderId: created.checkout.providerOrderId },
    });
    assert.equal(event.source, "RECONCILIATION");

    const issues = expectOk(
      await api.get("/admin/payments/reconciliation/issues?status=OPEN", sa.accessToken),
    );
    assert.equal((issues as unknown as unknown[]).length, 3);
    const first = nth(issues as unknown as { id: string; version: number }[], 0);
    expectOk(
      await api.post(
        `/admin/payments/reconciliation/issues/${first.id}/resolve`,
        { resolution: "Refunded by hand in the gateway dashboard.", version: first.version },
        sa.accessToken,
      ),
    );
    expectError(
      await api.post(
        `/admin/payments/reconciliation/issues/${first.id}/resolve`,
        { resolution: "Resolved again", version: first.version + 1 },
        sa.accessToken,
      ),
      409,
      "INVALID_TRANSITION",
    );
  });

  it("lets scoped staff book on a buyer's behalf and keeps finance data with finance", async () => {
    await createRole("box_office", [
      { permissionKey: "bookings.read", scopeType: "CITY" },
      { permissionKey: "bookings.create", scopeType: "CITY" },
    ]);
    await createRole("finance_desk", [
      { permissionKey: "payments.read", scopeType: "GLOBAL" },
      { permissionKey: "payments.reconcile", scopeType: "GLOBAL" },
    ]);
    await onboard(boxOffice, "Box Office", "box_office", ids.jaipur);
    await onboard(finance, "Finance Desk", "finance_desk");
    const token = boxOffice.accessToken;

    const events = expectOk(await api.get("/admin/bookings/bookable-events", token)) as unknown as {
      id: string;
      ticketTypes: { id: string }[];
    }[];
    assert.deepEqual(
      events.map((event) => event.id),
      [ids.jaipurEvent],
    );

    const listed = expectOk(await api.get("/admin/bookings?pageSize=100", token)) as unknown as {
      eventId: string;
    }[];
    assert.ok(listed.length > 0);
    assert.ok(listed.every((row) => row.eventId === ids.jaipurEvent));
    const udaipurOrder = await prisma.client.ticketOrder.findFirstOrThrow({
      where: { eventId: ids.udaipurEvent },
    });
    expectError(await api.get(`/admin/bookings/${udaipurOrder.id}`, token), 404, "NOT_FOUND");

    const body = {
      eventId: ids.jaipurEvent,
      buyer: buyer("phone-order"),
      items: [{ ticketTypeId: ids.general, quantity: 2 }],
      idempotencyKey: randomUUID(),
    };
    expectError(
      await api.post(
        "/admin/bookings",
        { ...body, eventId: ids.udaipurEvent, items: [{ ticketTypeId: ids.lake, quantity: 1 }] },
        token,
      ),
      404,
      "NOT_FOUND",
    );
    expectError(
      await api.post("/admin/bookings", { ...body, items: [{ ticketTypeId: ids.comp, quantity: 1 }] }, token),
      422,
      "VALIDATION_FAILED",
    );
    const created = expectOk(await api.post("/admin/bookings", body, token), 201);
    assert.equal(created.channel, "STAFF");
    assert.equal(created.status, "PENDING_PAYMENT");
    assert.equal(created.createdByName, "Box Office");
    assert.equal(created.payments, null);
    assert.equal(created.checkout.provider, "fake");
    assert.equal(created.history[0].actorName, "Box Office");
    const replay = expectOk(await api.post("/admin/bookings", body, token), 201);
    assert.equal(replay.id, created.id);
    assert.equal(replay.replayed, true);
    // Box office cannot cancel (bookings.manage) or see payments.
    expectError(
      await api.post(`/admin/bookings/${created.id}/cancel`, { reason: "Changed mind", version: 1 }, token),
      403,
      "FORBIDDEN",
    );
    expectError(await api.get("/admin/payments", token), 403, "FORBIDDEN");
    // Finance sees payments but not bookings.
    expectOk(await api.get("/admin/payments", finance.accessToken));
    expectError(await api.get("/admin/bookings", finance.accessToken), 403, "FORBIDDEN");

    // A super admin sees payments on the booking and can cancel an unpaid staff booking.
    const detail = expectOk(await api.get(`/admin/bookings/${created.id}`, sa.accessToken));
    assert.equal((detail.payments as unknown[]).length, 1);
    expectError(
      await api.post(
        `/admin/bookings/${created.id}/cancel`,
        { reason: "Buyer changed plans", version: 99 },
        sa.accessToken,
      ),
      409,
      "CONFLICT",
      "STALE_VERSION",
    );
    const cancelled = expectOk(
      await api.post(
        `/admin/bookings/${created.id}/cancel`,
        { reason: "Buyer changed plans", version: detail.version },
        sa.accessToken,
      ),
    );
    assert.equal(cancelled.status, "CANCELLED");
    assert.equal(cancelled.cancelReason, "Buyer changed plans");
  });

  it("issues complimentary tickets with bookings.manage: confirmed at once, no payment; cancelling returns them", async () => {
    const before = await counts(ids.comp);
    const created = expectOk(
      await api.post(
        "/admin/bookings",
        {
          eventId: ids.jaipurEvent,
          buyer: buyer("guest-list"),
          items: [{ ticketTypeId: ids.comp, quantity: 2 }],
          idempotencyKey: randomUUID(),
        },
        sa.accessToken,
      ),
      201,
    );
    assert.equal(created.status, "CONFIRMED");
    assert.equal(created.totalMinor, 0);
    assert.equal(created.checkout, null);
    assert.equal(created.holdExpiresAt, null);
    assert.deepEqual(await counts(ids.comp), { held: before.held, sold: before.sold + 2, capacity: 10 });
    assert.equal(await prisma.client.payment.count({ where: { orderId: created.id } }), 0);
    expectOk(
      await api.post(
        `/admin/bookings/${created.id}/cancel`,
        { reason: "Guest cannot attend", version: created.version },
        sa.accessToken,
      ),
    );
    assert.deepEqual(await counts(ids.comp), before);
  });

  it("keeps the inventory consistent with the bookings and writes an audit trail", async () => {
    const types = await prisma.client.ticketType.findMany();
    for (const type of types) {
      const holds = await prisma.client.inventoryHold.aggregate({
        where: { ticketTypeId: type.id, status: "ACTIVE" },
        _sum: { quantity: true },
      });
      const sold = await prisma.client.ticketOrderItem.aggregate({
        where: { ticketTypeId: type.id, order: { status: "CONFIRMED" } },
        _sum: { quantity: true },
      });
      assert.equal(type.heldCount, holds._sum.quantity ?? 0, `${type.name} held`);
      assert.equal(type.soldCount, sold._sum.quantity ?? 0, `${type.name} sold`);
      assert.ok(type.heldCount + type.soldCount <= type.capacity, type.name);
    }
    const actions = new Set(
      (await prisma.client.adminAuditLog.findMany({ select: { action: true } })).map((row) => row.action),
    );
    for (const action of [
      "booking.created",
      "booking.confirmed",
      "booking.expired",
      "booking.cancelled",
      "booking.unfulfillable",
      "payment.checkout_created",
      "payment.captured",
      "payment.failed",
      "reconciliation.issue_opened",
      "reconciliation.issue_resolved",
      "reconciliation.run",
    ]) {
      assert.ok(actions.has(action), action);
    }
    // Buyer contact details stay out of the audit trail.
    const created = await prisma.client.adminAuditLog.findFirstOrThrow({
      where: { action: "booking.created" },
    });
    assert.doesNotMatch(
      JSON.stringify([created.before, created.after, created.reason]),
      /@example\.test|\+91/,
    );
  });
});

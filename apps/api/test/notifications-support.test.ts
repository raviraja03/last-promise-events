import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";

import { createFirstSuperAdmin } from "../src/cli/super-admin.js";
import { EmailService } from "../src/infrastructure/email/index.js";
import { PrismaService } from "../src/infrastructure/prisma/index.js";
import { SecurityService } from "../src/infrastructure/security/index.js";
import {
  BullmqQueue,
  CATALOG,
  ChannelProviders,
  jobOptions,
  maskRecipient,
  NotificationDispatcher,
  NotificationsService,
  type QueueLike,
  render,
  retryDelaySeconds,
  validateTemplate,
} from "../src/modules/notifications/index.js";
import { PERMISSION_KEYS } from "../src/modules/rbac/index.js";
import { type RunningApp, startApp } from "./helpers.js";
import { startTestDatabase, type TestDatabase } from "./support/database.js";
import { freshIp, type Reply, signIn, StaffApi, StaffUser } from "./support/staff-api.js";

/**
 * Phase 9 (D27): the notification engine (templates, queue, retries, delivery logs) and customer support
 * against the real API, real migrations and an in-memory PostgreSQL. The poller is off: scenarios call
 * NotificationDispatcher.runDue() and read the dev outbox. Scenarios run in order and share state.
 */

const PASSWORD = "a-long-test-password-1";
const REASON = "Notifications test scenario";
const OPS = "ops@example.test";

const sa = new StaffUser("sa@example.test", PASSWORD);
const agent = new StaffUser("agent@example.test", PASSWORD);
const other = new StaffUser("other-agent@example.test", PASSWORD);
const viewer = new StaffUser("template-viewer@example.test", PASSWORD);

const roles: Record<string, string> = {};
const staffIds: Record<string, string> = {};
let database: TestDatabase;
let running: RunningApp;
let api: StaffApi;
let prisma: PrismaService;
let email: EmailService;
let dispatcher: NotificationDispatcher;
let notifications: NotificationsService;
let eventId: string;
let paidTypeId: string;
let freeTypeId: string;
let counter = 0;
let booking: { reference: string; token: string; orderId: string; buyerEmail: string };
let customerTicket: { number: string; token: string; id: string };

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

const put = (path: string, body: unknown, token = sa.accessToken) => api.call("PUT", path, { body, token });
const outboxTo = (to: string, template?: string) =>
  email.devOutbox().filter((entry) => entry.to === to && (!template || entry.template === template));

async function book(ticketTypeId: string, quantity: number, pay: boolean) {
  counter += 1;
  const buyerEmail = `buyer.${counter}@example.test`;
  const created = expectOk(
    await request(
      "POST",
      "/public/bookings",
      {
        eventId,
        buyer: { name: `Buyer ${counter}`, email: buyerEmail, phone: `+9198${10_000_000 + counter}` },
        items: [{ ticketTypeId, quantity }],
      },
      { "Idempotency-Key": randomUUID() },
    ),
    201,
  );
  if (pay) {
    expectOk(
      await request("POST", `/dev/fake-gateway/orders/${created.checkout.providerOrderId}/pay`, {
        outcome: "captured",
      }),
    );
  }
  const reference = created.booking.reference as string;
  const order = await prisma.client.ticketOrder.findUniqueOrThrow({ where: { reference } });
  return { reference, token: created.accessToken as string, orderId: order.id, buyerEmail };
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

async function onboard(user: StaffUser, roleKey: string) {
  const reply = await api.post(
    "/admin/staff/invitations",
    { email: user.email, fullName: user.email.split("@")[0], reason: REASON, roleIds: [roles[roleKey]] },
    sa.accessToken,
  );
  staffIds[user.email] = expectOk(reply, 201).staff.id as string;
  const token = await api.outboxToken(user.email, "staff-invitation");
  expectOk(await api.post("/admin/auth/invitations/accept", { token, password: user.password }));
  await signIn(api, user);
}

/** Messages queued for a source, oldest first. */
const messagesFor = (sourceType: string, sourceId: string) =>
  prisma.client.notificationMessage.findMany({
    where: { sourceType, sourceId },
    orderBy: [{ createdAt: "asc" }, { templateKey: "asc" }],
  });

/** Makes every queued message due now (tests do not wait out the retry backoff). */
const makeDue = () =>
  prisma.client.notificationMessage.updateMany({
    where: { status: "QUEUED" },
    data: { nextAttemptAt: new Date(Date.now() - 1_000) },
  });

describe("notifications and customer support (Phase 9)", () => {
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
        NOTIFICATION_POLL_INTERVAL_SECONDS: "0",
        NOTIFICATION_RATE_PER_MINUTE: "10000",
        NOTIFICATION_RECIPIENT_HOURLY_LIMIT: "1000",
        NOTIFICATION_MAX_ATTEMPTS: "3",
        NOTIFICATION_OPS_EMAIL: OPS,
      },
    });
    api = new StaffApi(running.baseUrl);
    prisma = running.app.get(PrismaService);
    email = running.app.get(EmailService);
    dispatcher = running.app.get(NotificationDispatcher);
    notifications = running.app.get(NotificationsService);
    await createFirstSuperAdmin(prisma.client, {
      email: sa.email,
      fullName: "Super Admin",
      password: sa.password,
    });
    await signIn(api, sa);
    const db = prisma.client;
    const city = await db.city.create({ data: { slug: "jaipur", name: "Jaipur", state: "Rajasthan" } });
    const category = await db.eventCategory.create({ data: { slug: "concerts", name: "Concerts" } });
    const event = await db.catalogueEvent.create({
      data: {
        slug: "sufi-night",
        title: "Sufi Night",
        summary: "Test event",
        categoryId: category.id,
        cityId: city.id,
        status: "PUBLISHED",
        publishedAt: new Date(),
        startsAt: new Date("2027-01-09T13:30:00Z"),
        endsAt: new Date("2027-01-09T17:30:00Z"),
      },
    });
    eventId = event.id;
    const type = (name: string, kind: string, priceMinor: number) =>
      db.ticketType.create({
        data: { eventId, name, kind, priceMinor: BigInt(priceMinor), capacity: 100, maxPerOrder: 10 },
      });
    paidTypeId = (await type("General", "GENERAL", 50_000)).id;
    freeTypeId = (await type("Free entry", "GENERAL", 0)).id;
  });

  after(async () => {
    await running?.close();
    await database?.stop();
  });

  // ─── Engine ────────────────────────────────────────────────────────────────────────────────────

  it("registers the Phase 9 permissions; the role templates still grant nothing (D9)", async () => {
    for (const key of [
      "notifications.templates.read",
      "notifications.templates.manage",
      "notifications.logs.read",
      "notifications.manage",
      "support.tickets.read",
      "support.tickets.create",
      "support.tickets.reply",
      "support.tickets.manage",
      "support.tickets.escalate",
    ]) {
      assert.ok(PERMISSION_KEYS.includes(key), key);
    }
    assert.equal(await prisma.client.rbacRolePermission.count(), 0);
  });

  it("validates templates: declared variables only, no secrets in subjects, channel limits", () => {
    for (const entry of CATALOG) {
      for (const [channel, text] of Object.entries(entry.channels)) {
        const problems = validateTemplate(entry, channel as "EMAIL", {
          subject: text.subject ?? null,
          body: text.body,
        });
        assert.deepEqual(problems, {}, `${entry.key} ${channel}`);
      }
    }
    const entry = CATALOG.find((item) => item.key === "account.customer_sign_in_code")!;
    const bad = validateTemplate(entry, "EMAIL", { subject: "Code {{code}}", body: "Hi {{unknown}} {{" });
    assert.ok(bad.subject, "secret variable in subject");
    assert.ok(bad.body, "unknown variable and stray braces");
    const sms = validateTemplate(entry, "SMS", { subject: "x", body: "y".repeat(1_001) });
    assert.ok(sms.subject && sms.body);
    // Subject values cannot inject headers; bodies keep their lines.
    const rendered = render({ subject: "Re: {{a}}", body: "{{a}}" }, { a: "x\r\nBcc: evil@example.test" });
    assert.equal(rendered.subject, "Re: x Bcc: evil@example.test");
    assert.equal(rendered.body, "x\r\nBcc: evil@example.test");
    assert.equal(
      maskRecipient("EMAIL", "asha.verma@example.test"),
      maskRecipient("EMAIL", "asha.verma@example.test"),
    );
    assert.doesNotMatch(maskRecipient("EMAIL", "asha.verma@example.test"), /asha\.verma/);
    assert.doesNotMatch(maskRecipient("SMS", "+919812345678"), /9812345/);
    assert.deepEqual(
      [1, 2, 3, 20].map((n) => retryDelaySeconds(30, n)),
      [30, 60, 120, 3_600],
    );
  });

  it("lists templates with lock reasons and refuses to activate a workflow that is not ready", async () => {
    const list = expectOk(await api.get("/admin/notifications/templates", sa.accessToken)) as unknown as {
      key: string;
      channel: string;
      active: boolean;
      locked: string | null;
    }[];
    const find = (key: string, channel: string) =>
      list.find((item) => item.key === key && item.channel === channel);
    assert.equal(find("booking.confirmed", "EMAIL")?.active, true);
    assert.equal(find("booking.confirmed", "SMS")?.active, false);
    assert.match(find("booking.confirmed", "SMS")?.locked ?? "", /DLT/);
    assert.equal(find("event.reminder", "EMAIL")?.active, false);
    assert.equal(find("refund.updated", "EMAIL")?.active, false);
    assert.ok(!list.some((item) => item.channel === "WHATSAPP"));

    const reminder = expectOk(
      await api.get("/admin/notifications/templates/event.reminder/EMAIL", sa.accessToken),
    );
    expectError(
      await put("/admin/notifications/templates/event.reminder/EMAIL", {
        subject: reminder.subject,
        body: reminder.body,
        active: true,
        dltTemplateId: null,
        version: 0,
      }),
      409,
      "CONFLICT",
      "WORKFLOW_NOT_READY",
    );
  });

  it("edits a template with preview, version checks and an audit entry, and can reset it", async () => {
    const path = "/admin/notifications/templates/booking.confirmed/EMAIL";
    const current = expectOk(await api.get(path, sa.accessToken));
    assert.equal(current.version, 0);
    assert.equal(current.customised, false);
    assert.match(current.preview.subject, /Sunset Sufi Night/);

    const preview = expectOk(
      await api.post(
        `${path}/preview`,
        { subject: "Hi {{buyerName}} {{nope}}", body: "{{reference}}" },
        sa.accessToken,
      ),
    );
    assert.equal(preview.valid, false);
    assert.ok(preview.problems.subject);

    expectError(
      await put(path, { subject: "{{nope}}", body: "x", active: true, dltTemplateId: null, version: 0 }),
      422,
      "VALIDATION_FAILED",
    );
    const body = `${current.body}\n\nSee you there!`;
    const saved = expectOk(
      await put(path, {
        subject: "Confirmed: {{eventTitle}}",
        body,
        active: true,
        dltTemplateId: null,
        version: 0,
      }),
    );
    assert.equal(saved.version, 1);
    assert.equal(saved.customised, true);
    expectError(
      await put(path, { subject: "Again", body, active: true, dltTemplateId: null, version: 0 }),
      409,
      "CONFLICT",
      "STALE_VERSION",
    );
    const audit = await prisma.client.adminAuditLog.count({
      where: { action: "notification.template_updated" },
    });
    assert.equal(audit, 1);
    // Booking confirmations now use the edited subject (checked when one is delivered, below).
  });

  it("queues confirmation, payment and ticket e-mails in the booking's transaction, once", async () => {
    booking = await book(paidTypeId, 2, true);
    const queued = await messagesFor("ticket_order", booking.orderId);
    assert.deepEqual(queued.map((row) => row.templateKey).sort(), [
      "booking.confirmed",
      "payment.captured",
      "ticket.delivered",
    ]);
    for (const row of queued) {
      assert.equal(row.channel, "EMAIL"); // SMS waits for DLT
      assert.equal(row.status, "QUEUED");
      assert.equal(row.recipient, booking.buyerEmail);
      assert.notEqual(row.recipientMasked, booking.buyerEmail);
    }
    const confirmed = queued.find((row) => row.templateKey === "booking.confirmed")!;
    assert.deepEqual(confirmed.variables, {
      buyerName: "Buyer 1",
      reference: booking.reference,
      eventTitle: "Sufi Night",
      eventStart: "Sat 9 Jan 2027, 7:00 pm",
      ticketCount: "2",
      total: "₹1,000.00",
    });
    // A replayed capture queues nothing more.
    const payment = await prisma.client.payment.findUniqueOrThrow({ where: { orderId: booking.orderId } });
    expectOk(
      await request("POST", `/dev/fake-gateway/orders/${payment.providerOrderId}/pay`, {
        outcome: "captured",
      }),
    );
    assert.equal((await messagesFor("ticket_order", booking.orderId)).length, 3);
    // An unpaid booking queues nothing.
    const unpaid = await book(paidTypeId, 1, false);
    assert.equal((await messagesFor("ticket_order", unpaid.orderId)).length, 0);
  });

  it("delivers due messages to the dev outbox with the tickets' QR codes attached", async () => {
    assert.ok((await dispatcher.runDue()) >= 3);
    const rows = await messagesFor("ticket_order", booking.orderId);
    assert.ok(rows.every((row) => row.status === "SENT" && row.attempts === 1 && row.sentAt));
    const sent = outboxTo(booking.buyerEmail);
    assert.equal(sent.length, 3);
    const confirmation = sent.find((entry) => entry.template === "booking.confirmed")!;
    assert.equal(confirmation.subject, "Confirmed: Sufi Night");
    assert.match(confirmation.text, /See you there!/);
    const tickets = sent.find((entry) => entry.template === "ticket.delivered")!;
    assert.deepEqual(
      tickets.attachments.map((file) => [file.filename, file.contentType]),
      [`${booking.reference}-01.gif`, `${booking.reference}-02.gif`].map((name) => [name, "image/gif"]),
    );
    assert.ok(tickets.attachments.every((file) => file.bytes > 100));
    assert.match(tickets.text, new RegExp(`${booking.reference}-01\\n${booking.reference}-02`));
    // Attempts are logged; nothing is due any more.
    assert.equal(
      await prisma.client.notificationAttempt.count({
        where: { outcome: "SENT", messageId: { in: rows.map((row) => row.id) } },
      }),
      3,
    );
    assert.equal(await dispatcher.runDue(), 0);
  });

  it("queues a cancellation e-mail for a free booking cancelled by staff", async () => {
    const free = await book(freeTypeId, 1, false);
    const confirmed = await messagesFor("ticket_order", free.orderId);
    assert.deepEqual(confirmed.map((row) => row.templateKey).sort(), [
      "booking.confirmed",
      "ticket.delivered",
    ]);
    const order = await prisma.client.ticketOrder.findUniqueOrThrow({ where: { id: free.orderId } });
    expectOk(
      await api.post(
        `/admin/bookings/${free.orderId}/cancel`,
        { reason: "Guest list changed", version: order.version },
        sa.accessToken,
      ),
    );
    const cancelled = (await messagesFor("ticket_order", free.orderId)).find(
      (row) => row.templateKey === "booking.cancelled",
    );
    assert.ok(cancelled);
    assert.equal((cancelled.variables as Record<string, string>).reason, "Guest list changed");
  });

  it("retries a temporary provider failure with backoff, then delivers", async () => {
    await dispatcher.runDue(); // flush the free booking's messages
    const [id] = await notifications.notify({
      templateKey: "ops.reconciliation_issue",
      to: { EMAIL: OPS },
      variables: {
        kind: "AMOUNT_MISMATCH",
        reference: "",
        link: "https://admin.example.test/payments/reconciliation",
      },
      dedupeKey: `test-retry-${randomUUID()}`,
    });
    assert.ok(id);
    email.simulateFailures(1, true);
    await dispatcher.runDue();
    let row = await prisma.client.notificationMessage.findUniqueOrThrow({ where: { id } });
    assert.equal(row.status, "QUEUED");
    assert.equal(row.attempts, 1);
    assert.equal(row.lastErrorCode, "SIMULATED_TEMPORARY");
    assert.ok(row.nextAttemptAt.getTime() > Date.now());
    assert.equal(await dispatcher.runDue(), 0, "not due before the backoff");
    await makeDue();
    await dispatcher.runDue();
    row = await prisma.client.notificationMessage.findUniqueOrThrow({ where: { id } });
    assert.equal(row.status, "SENT");
    assert.equal(row.attempts, 2);
    const log = expectOk(await api.get(`/admin/notifications/messages/${id}`, sa.accessToken));
    assert.deepEqual(
      log.attemptLog.map((attempt: { outcome: string }) => attempt.outcome),
      ["RETRY", "SENT"],
    );
    assert.equal(log.recipient, row.recipientMasked);
    assert.ok(!JSON.stringify(log).includes(OPS));
  });

  it("fails permanently on a permanent error or after the last attempt; staff retry or cancel", async () => {
    const enqueue = async () => {
      const [id] = await notifications.notify({
        templateKey: "ops.reconciliation_issue",
        to: { EMAIL: OPS },
        variables: { kind: "WEBHOOK_UNMATCHED", link: "https://admin.example.test/payments/reconciliation" },
        dedupeKey: `test-fail-${randomUUID()}`,
      });
      return id!;
    };
    const permanent = await enqueue();
    email.simulateFailures(1, false);
    await dispatcher.runDue();
    let row = await prisma.client.notificationMessage.findUniqueOrThrow({ where: { id: permanent } });
    assert.equal(row.status, "FAILED");
    assert.equal(row.attempts, 1);

    const exhausted = await enqueue();
    email.simulateFailures(3, true);
    for (let attempt = 0; attempt < 3; attempt += 1) {
      await makeDue();
      await dispatcher.runDue();
    }
    row = await prisma.client.notificationMessage.findUniqueOrThrow({ where: { id: exhausted } });
    assert.equal(row.status, "FAILED");
    assert.equal(row.attempts, 3);

    const failed = expectOk(await api.get("/admin/notifications/messages?status=FAILED", sa.accessToken));
    assert.ok((failed as unknown as { id: string }[]).some((item) => item.id === permanent));
    const monitor = expectOk(await api.get("/admin/notifications/monitoring", sa.accessToken));
    assert.ok(monitor.byStatus.FAILED >= 2);
    assert.equal(monitor.queue, "poller");
    assert.deepEqual(monitor.providers, { EMAIL: "dev-outbox", SMS: "fake-sms", PUSH: "fake-push" });

    const retried = expectOk(
      await api.post(
        `/admin/notifications/messages/${permanent}/retry`,
        {
          version: (await prisma.client.notificationMessage.findUniqueOrThrow({ where: { id: permanent } }))
            .version,
        },
        sa.accessToken,
      ),
    );
    assert.equal(retried.status, "QUEUED");
    const bulk = expectOk(await api.post("/admin/notifications/messages/retry-failed", {}, sa.accessToken));
    assert.equal(bulk.retried, 1);
    await dispatcher.runDue();
    for (const id of [permanent, exhausted]) {
      assert.equal(
        (await prisma.client.notificationMessage.findUniqueOrThrow({ where: { id } })).status,
        "SENT",
      );
    }

    const queued = await enqueue();
    const toCancel = await prisma.client.notificationMessage.findUniqueOrThrow({ where: { id: queued } });
    const cancelled = expectOk(
      await api.post(
        `/admin/notifications/messages/${queued}/cancel`,
        { version: toCancel.version, reason: "Duplicate alert" },
        sa.accessToken,
      ),
    );
    assert.equal(cancelled.status, "CANCELLED");
    assert.equal(await dispatcher.runDue(), 0);
  });

  it("seals secret variables to their message; a tampered or moved payload does not open", () => {
    const security = running.app.get(SecurityService);
    const sealed = security.sealNotificationSecrets("m-1", JSON.stringify({ code: "123456" }));
    assert.ok(!sealed.includes("123456"));
    assert.equal(JSON.parse(security.openNotificationSecrets("m-1", sealed)).code, "123456");
    assert.throws(() => security.openNotificationSecrets("m-2", sealed));
  });

  it("keeps SMS and push on fake providers that refuse to send in production or without DLT", async () => {
    const providers = running.app.get(ChannelProviders);
    await assert.rejects(
      providers.sms.send({
        channel: "SMS",
        to: "+919812345678",
        subject: null,
        body: "x",
        templateKey: "t",
        dltTemplateId: null,
        attachments: [],
      }),
      /DLT/,
    );
    const pushed = await providers.push.send({
      channel: "PUSH",
      to: "device-token-0123456789abcdef",
      subject: "Hi",
      body: "x",
      templateKey: "t",
      dltTemplateId: null,
      attachments: [],
    });
    assert.ok(pushed.providerMessageId);
  });

  it("hands BullMQ one job per attempt with a stable job ID (the database decides retries)", async () => {
    assert.deepEqual(jobOptions("abc", 2), {
      jobId: "abc-2",
      attempts: 1,
      removeOnComplete: { count: 1_000 },
      removeOnFail: { count: 5_000 },
    });
    const added: unknown[][] = [];
    const stand: QueueLike = {
      add: async (...args) => {
        added.push(args);
      },
      close: async () => undefined,
    };
    const queue = new BullmqQueue("redis://localhost:6379", stand);
    await queue.start(async () => undefined);
    await queue.dispatch([
      { id: "m1", attempt: 1 },
      { id: "m2", attempt: 3 },
    ]);
    assert.deepEqual(
      added.map(([name, data, options]) => [name, data, (options as { jobId: string }).jobId]),
      [
        ["deliver", { messageId: "m1" }, "m1-1"],
        ["deliver", { messageId: "m2" }, "m2-3"],
      ],
    );
    await queue.close();
  });

  it("restricts templates and logs to their permissions", async () => {
    await createRole("template_viewer", [
      { permissionKey: "notifications.templates.read", scopeType: "GLOBAL" },
    ]);
    await onboard(viewer, "template_viewer");
    expectOk(await api.get("/admin/notifications/templates", viewer.accessToken));
    expectError(await api.get("/admin/notifications/messages", viewer.accessToken), 403, "FORBIDDEN");
    expectError(await api.get("/admin/notifications/monitoring", viewer.accessToken), 403, "FORBIDDEN");
    expectError(
      await put(
        "/admin/notifications/templates/booking.cancelled/EMAIL",
        { subject: "x", body: "y", active: true, dltTemplateId: null, version: 0 },
        viewer.accessToken,
      ),
      403,
      "FORBIDDEN",
    );
    expectError(await request("GET", "/admin/notifications/messages"), 401, "UNAUTHENTICATED");
  });

  // ─── Support ───────────────────────────────────────────────────────────────────────────────────

  it("takes a request from the contact form and acknowledges it by e-mail", async () => {
    const form = {
      name: "Asha Verma",
      email: "Asha@Example.test",
      phone: "",
      subject: "Change of seats",
      category: "BOOKING",
      message: "Can we sit together please?",
    };
    expectError(
      await request("POST", "/public/support/tickets", { ...form, website: "spam" }),
      422,
      "VALIDATION_FAILED",
    );
    expectError(
      await request("POST", "/public/support/tickets", { ...form, email: "", phone: "" }),
      422,
      "VALIDATION_FAILED",
    );
    expectError(
      await request("POST", "/public/support/tickets", { ...form, subject: "Line\nBcc: x" }),
      422,
      "VALIDATION_FAILED",
    );
    const created = expectOk(await request("POST", "/public/support/tickets", form), 201);
    assert.match(created.ticket.number, /^LPS-[0-9A-HJKMNP-TV-Z]{8}$/);
    assert.match(created.accessToken, /^lpsp_/);
    assert.equal(created.ticket.status, "NEW");
    assert.deepEqual(
      created.ticket.messages.map((message: { from: string }) => message.from),
      ["CUSTOMER"],
    );
    const row = await prisma.client.supportTicket.findUniqueOrThrow({
      where: { number: created.ticket.number },
    });
    assert.equal(row.customerEmail, "asha@example.test");
    assert.equal(row.channel, "WEB_FORM");
    customerTicket = { number: row.number, token: created.accessToken, id: row.id };

    await dispatcher.runDue();
    const ack = outboxTo("asha@example.test", "support.ticket_received");
    assert.equal(ack.length, 1);
    assert.match(ack[0]!.text, new RegExp(row.number));

    // Only the ticket's token opens it; a wrong token looks like an unknown number.
    expectError(await request("GET", `/public/support/tickets/${row.number}`), 404, "NOT_FOUND");
    expectError(
      await request("GET", `/public/support/tickets/${row.number}`, undefined, {
        "X-Support-Token": "lpsp_x",
      }),
      404,
      "NOT_FOUND",
    );
    const view = expectOk(
      await request("GET", `/public/support/tickets/${row.number.toLowerCase()}`, undefined, {
        "X-Support-Token": customerTicket.token,
      }),
    );
    assert.equal(view.subject, "Change of seats");
  });

  it("limits requests per contact per hour", async () => {
    const form = {
      name: "Spam Bot",
      email: "flood@example.test",
      subject: "Hello",
      category: "OTHER",
      message: "Hello there",
    };
    for (let n = 0; n < 5; n += 1) expectOk(await request("POST", "/public/support/tickets", form), 201);
    expectError(await request("POST", "/public/support/tickets", form), 429, "RATE_LIMITED");
  });

  it("takes a request from a booking link with the buyer's details", async () => {
    const path = `/public/support/bookings/${booking.reference}/tickets`;
    const body = { subject: "Wheelchair access", category: "EVENT", message: "Is there step-free access?" };
    expectError(await request("POST", path, body), 404, "NOT_FOUND");
    const created = expectOk(await request("POST", path, body, { "X-Booking-Token": booking.token }), 201);
    assert.equal(created.ticket.orderReference, booking.reference);
    const row = await prisma.client.supportTicket.findUniqueOrThrow({
      where: { number: created.ticket.number },
    });
    assert.equal(row.channel, "BOOKING");
    assert.equal(row.customerEmail, booking.buyerEmail);
    assert.equal(row.orderId, booking.orderId);
    assert.equal(row.eventId, eventId);
  });

  it("scopes the inbox: agents see tickets assigned to them or recorded by them", async () => {
    await createRole(
      "support_agent",
      ["support.tickets.read", "support.tickets.reply", "support.tickets.manage", "support.tickets.escalate"]
        .map((permissionKey) => [
          { permissionKey, scopeType: "ASSIGNED_LEAD" },
          { permissionKey, scopeType: "OWNED_RECORD" },
        ])
        .flat()
        .concat([{ permissionKey: "support.tickets.create", scopeType: "GLOBAL" }]),
    );
    await onboard(agent, "support_agent");
    await onboard(other, "support_agent");

    const inbox = () => api.get("/admin/support/tickets", agent.accessToken);
    assert.equal((expectOk(await inbox()) as unknown as unknown[]).length, 0);
    expectError(
      await api.get(`/admin/support/tickets/${customerTicket.id}`, agent.accessToken),
      404,
      "NOT_FOUND",
    );

    const before = expectOk(await api.get(`/admin/support/tickets/${customerTicket.id}`, sa.accessToken));
    const assigned = expectOk(
      await put(`/admin/support/tickets/${customerTicket.id}/assignee`, {
        assigneeId: staffIds[agent.email],
        version: before.ticket.version,
      }),
    );
    assert.equal(assigned.ticket.status, "OPEN");
    assert.equal(assigned.ticket.assignee.id, staffIds[agent.email]);
    const mine = expectOk(await inbox()) as unknown as { id: string }[];
    assert.deepEqual(
      mine.map((ticket) => ticket.id),
      [customerTicket.id],
    );
    assert.equal(
      (expectOk(await api.get("/admin/support/tickets", other.accessToken)) as unknown as unknown[]).length,
      0,
    );
    const summary = expectOk(await api.get("/admin/support/summary", agent.accessToken));
    assert.equal(summary.mine, 1);

    // A ticket the other agent records is theirs (OWNED_RECORD), not the first agent's.
    const recorded = expectOk(
      await api.post(
        "/admin/support/tickets",
        {
          channel: "PHONE",
          name: "Ravi Kumar",
          phone: "98765 43210",
          subject: "Lost ticket",
          category: "TICKET",
          priority: "HIGH",
          message: "Caller lost the e-mail with their tickets.",
          orderReference: booking.reference,
        },
        other.accessToken,
      ),
      201,
    );
    assert.equal(recorded.ticket.customer.phone, "+919876543210");
    assert.equal(recorded.ticket.orderReference, booking.reference);
    assert.equal(recorded.ticket.createdBy.id, staffIds[other.email]);
    expectError(
      await api.get(`/admin/support/tickets/${recorded.ticket.id}`, agent.accessToken),
      404,
      "NOT_FOUND",
    );
    expectError(
      await api.post(
        "/admin/support/tickets",
        {
          channel: "WEB_FORM",
          name: "X Y",
          email: "x@example.test",
          subject: "Hi",
          category: "OTHER",
          message: "Hello there",
        },
        other.accessToken,
      ),
      422,
      "VALIDATION_FAILED",
    );
  });

  it("replies by e-mail, keeps internal notes from the customer, and records the history", async () => {
    let detail = expectOk(await api.get(`/admin/support/tickets/${customerTicket.id}`, agent.accessToken));
    detail = expectOk(
      await api.post(
        `/admin/support/tickets/${customerTicket.id}/notes`,
        { body: "Seats 12 and 13 in row C are free." },
        agent.accessToken,
      ),
    );
    expectError(
      await api.post(
        `/admin/support/tickets/${customerTicket.id}/replies`,
        { body: "We have moved you.", version: detail.ticket.version + 5 },
        agent.accessToken,
      ),
      409,
      "CONFLICT",
      "STALE_VERSION",
    );
    detail = expectOk(
      await api.post(
        `/admin/support/tickets/${customerTicket.id}/replies`,
        { body: "We have moved you to row C, seats 12 and 13.", version: detail.ticket.version },
        agent.accessToken,
      ),
    );
    assert.equal(detail.ticket.status, "WAITING_ON_CUSTOMER");
    assert.ok(detail.ticket.firstResponseAt);
    const reply = detail.messages.find((message: { kind: string }) => message.kind === "PUBLIC_REPLY");
    assert.ok(reply.notificationMessageId);
    assert.equal(reply.author.id, staffIds[agent.email]);

    await dispatcher.runDue();
    const mail = outboxTo("asha@example.test", "support.reply");
    assert.equal(mail.length, 1);
    assert.match(mail[0]!.text, /row C, seats 12 and 13/);
    assert.ok(!mail[0]!.text.includes("are free"), "internal note never e-mailed");

    const view = expectOk(
      await request("GET", `/public/support/tickets/${customerTicket.number}`, undefined, {
        "X-Support-Token": customerTicket.token,
      }),
    );
    assert.deepEqual(
      view.messages.map((message: { from: string }) => message.from),
      ["CUSTOMER", "SUPPORT"],
    );
    assert.ok(!JSON.stringify(view).includes("are free"));
    assert.ok(!JSON.stringify(view).includes(staffIds[agent.email]!));

    // The customer answers: the ticket is open again.
    const answered = expectOk(
      await request(
        "POST",
        `/public/support/tickets/${customerTicket.number}/messages`,
        { message: "Thank you, that works." },
        { "X-Support-Token": customerTicket.token },
      ),
      201,
    );
    assert.equal(answered.status, "OPEN");
    detail = expectOk(await api.get(`/admin/support/tickets/${customerTicket.id}`, agent.accessToken));
    assert.deepEqual(
      detail.history.map((entry: { action: string; toValue: string }) => `${entry.action}:${entry.toValue}`),
      [
        "CREATED:NEW",
        `ASSIGNED:${staffIds[agent.email]}`,
        "STATUS:OPEN",
        "STATUS:WAITING_ON_CUSTOMER",
        "STATUS:OPEN",
      ],
    );
    assert.ok(
      detail.communications.some(
        (message: { templateKey: string }) => message.templateKey === "support.reply",
      ),
    );
    assert.ok(!JSON.stringify(detail.communications).includes("asha@example.test"));
  });

  it("escalates to a supervisor by e-mail, then resolves, closes and reopens", async () => {
    let detail = expectOk(await api.get(`/admin/support/tickets/${customerTicket.id}`, agent.accessToken));
    expectError(
      await api.post(
        `/admin/support/tickets/${customerTicket.id}/escalate`,
        { toStaffId: staffIds[agent.email], reason: "Needs a manager", version: detail.ticket.version },
        agent.accessToken,
      ),
      422,
      "VALIDATION_FAILED",
    );
    detail = expectOk(
      await api.post(
        `/admin/support/tickets/${customerTicket.id}/escalate`,
        {
          toStaffId: staffIds[other.email],
          reason: "Customer asks for a refund",
          version: detail.ticket.version,
        },
        agent.accessToken,
      ),
    );
    // Handed to the supervisor, it left the agent's scope: a receipt, not the ticket.
    assert.equal(detail.outOfScope, true);
    assert.deepEqual(Object.keys(detail.ticket).sort(), ["id", "number", "status"]);
    detail = expectOk(await api.get(`/admin/support/tickets/${customerTicket.id}`, other.accessToken));
    assert.equal(detail.ticket.escalation.level, 1);
    assert.equal(detail.ticket.escalation.reason, "Customer asks for a refund");
    assert.equal(detail.ticket.assignee.id, staffIds[other.email]);
    assert.equal(detail.ticket.priority, "HIGH");
    await dispatcher.runDue();
    const alert = outboxTo(other.email, "support.ticket_escalated");
    assert.equal(alert.length, 1);
    assert.match(alert[0]!.text, /Customer asks for a refund/);
    // Reassigned away, the first agent no longer sees it; the supervisor does.
    expectError(
      await api.get(`/admin/support/tickets/${customerTicket.id}`, agent.accessToken),
      404,
      "NOT_FOUND",
    );

    expectError(
      await api.post(
        `/admin/support/tickets/${customerTicket.id}/close`,
        { version: detail.ticket.version },
        other.accessToken,
      ),
      409,
      "INVALID_TRANSITION",
    );
    const resolved = expectOk(
      await api.post(
        `/admin/support/tickets/${customerTicket.id}/resolve`,
        { resolution: "Seats moved to row C.", version: detail.ticket.version },
        other.accessToken,
      ),
    );
    assert.equal(resolved.ticket.status, "RESOLVED");
    await dispatcher.runDue();
    assert.equal(outboxTo("asha@example.test", "support.ticket_resolved").length, 1);

    const closed = expectOk(
      await api.post(
        `/admin/support/tickets/${customerTicket.id}/close`,
        { version: resolved.ticket.version },
        other.accessToken,
      ),
    );
    assert.equal(closed.ticket.status, "CLOSED");
    expectError(
      await request(
        "POST",
        `/public/support/tickets/${customerTicket.number}/messages`,
        { message: "One more thing" },
        { "X-Support-Token": customerTicket.token },
      ),
      409,
      "CONFLICT",
      "TICKET_CLOSED",
    );
    const reopened = expectOk(
      await api.post(
        `/admin/support/tickets/${customerTicket.id}/reopen`,
        { reason: "Customer called back", version: closed.ticket.version },
        other.accessToken,
      ),
    );
    assert.equal(reopened.ticket.status, "OPEN");
    assert.equal(reopened.ticket.resolution, null);
    const actions = await prisma.client.adminAuditLog.findMany({
      where: { targetType: "support_ticket", targetId: customerTicket.id },
      select: { action: true },
    });
    for (const action of [
      "support.assigned",
      "support.replied",
      "support.note_added",
      "support.escalated",
      "support.resolved",
      "support.closed",
      "support.reopened",
    ]) {
      assert.ok(
        actions.some((row) => row.action === action),
        action,
      );
    }
  });

  it("queues an operations alert when payment reconciliation opens an issue", async () => {
    const payments = await import("../src/modules/payments/index.js");
    const service = running.app.get(payments.PaymentsService);
    await prisma.client.$transaction(async (tx) => {
      await service.openIssue(
        tx,
        { requestId: "test", ip: undefined, userAgent: undefined, actorId: undefined, actorRoleKeys: [] },
        {
          kind: "UNKNOWN_PROVIDER_ORDER",
          dedupeKey: `test-${randomUUID()}`,
          orderReference: booking.reference,
          detail: "Test issue",
        },
      );
    });
    await dispatcher.runDue();
    const alert = outboxTo(OPS, "ops.reconciliation_issue").find((entry) =>
      entry.text.includes(booking.reference),
    );
    assert.ok(alert);
    assert.match(alert.text, /\/payments\/reconciliation/);
  });
});

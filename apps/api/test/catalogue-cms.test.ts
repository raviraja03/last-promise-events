import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";

import { createFirstSuperAdmin } from "../src/cli/super-admin.js";
import { PrismaService } from "../src/infrastructure/prisma/index.js";
import { PERMISSION_KEYS } from "../src/modules/rbac/index.js";
import { type RunningApp, startApp } from "./helpers.js";
import { startTestDatabase, type TestDatabase } from "./support/database.js";
import { GIF_BYTES, jpegBytes, pngBytes, SVG_BYTES } from "./support/images.js";
import { freshIp, type Reply, signIn, StaffApi, StaffUser } from "./support/staff-api.js";

/**
 * Phase 5: event catalogue and CMS against the real API, real migrations and an in-memory PostgreSQL.
 * Scenarios run in order and share state. Covers CRUD, permissions and scopes, validation, the
 * publishing lifecycle, media handling, the public API and audit history.
 */

const PASSWORD = "a-long-test-password-1";
const REASON = "Catalogue test scenario";
const MEDIA_MAX_BYTES = 64 * 1024;
const DAY = 86_400_000;

const sa = new StaffUser("sa@example.test", PASSWORD);
const editor = new StaffUser("editor@example.test", PASSWORD);
const publisher = new StaffUser("publisher@example.test", PASSWORD);
const reader = new StaffUser("reader@example.test", PASSWORD);
const writer = new StaffUser("writer@example.test", PASSWORD);
const cmsPublisher = new StaffUser("cms-publisher@example.test", PASSWORD);

const ids: Record<string, string> = {};
let database: TestDatabase;
let running: RunningApp;
let api: StaffApi;
let prisma: PrismaService;
let mediaDir: string;

const iso = (offsetMs: number) => new Date(Date.now() + offsetMs).toISOString();
const START = iso(30 * DAY);
const END = iso(30 * DAY + 4 * 3_600_000);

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

async function upload(
  token: string,
  bytes: Buffer,
  type = "image/png",
  query = "?fileName=cover.png",
): Promise<Reply> {
  const response = await fetch(`${api.baseUrl}/api/v1/admin/media${query}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": type, "X-Forwarded-For": freshIp() },
    body: new Uint8Array(bytes),
  });
  const text = await response.text();
  return { status: response.status, body: text ? (JSON.parse(text) as Record<string, any>) : {} };
}

async function createRole(key: string, grants: { permissionKey: string; scopeType: string }[]) {
  const created = expectOk(
    await api.post("/admin/roles", { key, name: key.replace(/_/g, " "), reason: REASON }, sa.accessToken),
    201,
  );
  expectOk(await put(`/admin/roles/${created.id}/grants`, { grants, reason: REASON }, sa.accessToken));
  ids[`role:${key}`] = created.id as string;
}

async function onboard(user: StaffUser, fullName: string, roleKey: string, cityScope?: string) {
  const reply = await api.post(
    "/admin/staff/invitations",
    { email: user.email, fullName, reason: REASON, roleIds: [ids[`role:${roleKey}`]] },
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

describe("event catalogue and CMS (Phase 5)", () => {
  before(async () => {
    database = await startTestDatabase();
    mediaDir = mkdtempSync(join(tmpdir(), "lp-media-test-"));
    running = await startApp({
      probes: false,
      env: {
        DATABASE_URL: database.url,
        DATABASE_POOL_MAX: database.poolMax,
        TRUST_PROXY: "loopback",
        RATE_LIMIT_MAX: "10000",
        STAFF_AUTH_SECRET: "test-only-staff-auth-secret-0123456789abcdef",
        STAFF_MFA_ENCRYPTION_KEY: Buffer.alloc(32, 5).toString("base64"),
        MEDIA_LOCAL_DIR: mediaDir,
        MEDIA_MAX_BYTES: String(MEDIA_MAX_BYTES),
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
    if (mediaDir) rmSync(mediaDir, { recursive: true, force: true });
  });

  it("registers the Phase 5 permissions; the role templates still grant nothing (D9)", async () => {
    for (const key of [
      "events.read",
      "events.create",
      "events.update",
      "events.publish",
      "events.archive",
      "tickets.manage",
      "catalogue.manage",
      "media.upload",
      "cms.read",
      "cms.manage",
      "cms.publish",
    ]) {
      assert.ok(PERMISSION_KEYS.includes(key), key);
    }
    assert.equal(await prisma.client.rbacPermission.count(), PERMISSION_KEYS.length);
    assert.equal(await prisma.client.rbacRolePermission.count(), 0);
  });

  it("manages cities, two-level categories, tags and venues with validation", async () => {
    const token = sa.accessToken;
    ids.jaipur = expectOk(
      await api.post("/admin/cities", { name: "Jaipur", state: "Rajasthan" }, token),
      201,
    ).id;
    ids.udaipur = expectOk(
      await api.post("/admin/cities", { name: "Udaipur", state: "Rajasthan" }, token),
      201,
    ).id;
    expectError(
      await api.post("/admin/cities", { name: "Jaipur", state: "Rajasthan" }, token),
      409,
      "ALREADY_EXISTS",
      "slug",
    );
    expectError(
      await api.post("/admin/cities", { name: "Nowhere", state: "X", timezone: "Mars/Olympus" }, token),
      422,
      "VALIDATION_FAILED",
      "timezone",
    );

    const music = expectOk(await api.post("/admin/categories", { name: "Music" }, token), 201);
    assert.equal(music.slug, "music");
    ids.music = music.id;
    ids.live = expectOk(
      await api.post("/admin/categories", { name: "Live music", parentId: ids.music }, token),
      201,
    ).id;
    expectError(
      await api.post("/admin/categories", { name: "Too deep", parentId: ids.live }, token),
      422,
      "VALIDATION_FAILED",
      "parentId",
    );
    expectError(
      await patch(`/admin/categories/${ids.music}`, { parentId: ids.music }, token),
      422,
      "VALIDATION_FAILED",
      "parentId",
    );
    const tree = expectOk(await api.get("/admin/categories", token)) as unknown as {
      id: string;
      children: { id: string }[];
    }[];
    assert.deepEqual(
      tree.find((node) => node.id === ids.music)?.children.map((child) => child.id),
      [ids.live],
    );

    ids.tagOutdoor = expectOk(await api.post("/admin/tags", { name: "Outdoor" }, token), 201).id;

    const venue = {
      cityId: ids.jaipur,
      name: "Amber Lawns",
      addressLine1: "Amer Road",
      pin: "302001",
      latitude: 26.98,
      longitude: 75.85,
      capacity: 500,
      facilities: ["Parking", "Step-free access"],
    };
    expectError(
      await api.post("/admin/venues", { ...venue, pin: "02001" }, token),
      422,
      "VALIDATION_FAILED",
      "pin",
    );
    expectError(
      await api.post("/admin/venues", { ...venue, longitude: undefined }, token),
      422,
      "VALIDATION_FAILED",
      "latitude",
    );
    expectError(
      await api.post("/admin/venues", { ...venue, mapUrl: "javascript:alert(1)" }, token),
      422,
      "VALIDATION_FAILED",
      "mapUrl",
    );
    const created = expectOk(await api.post("/admin/venues", venue, token), 201);
    assert.equal(created.latitude, 26.98);
    ids.amber = created.id;
    ids.lakeside = expectOk(
      await api.post(
        "/admin/venues",
        { ...venue, cityId: ids.udaipur, name: "Lakeside Hall", pin: "313001" },
        token,
      ),
      201,
    ).id;
    expectError(
      await patch(`/admin/venues/${ids.amber}`, { cityId: ids.udaipur }, token),
      422,
      "VALIDATION_FAILED",
      "cityId",
    );
    const venues = expectOk(
      await api.get(`/admin/venues?cityId=${ids.jaipur}`, token),
    ) as unknown as unknown[];
    assert.equal(venues.length, 1);
  });

  it("sets up scoped staff: a Jaipur event editor, a publisher, a reader and CMS editors", async () => {
    await createRole("jaipur_event_editor", [
      { permissionKey: "events.read", scopeType: "CITY" },
      { permissionKey: "events.create", scopeType: "CITY" },
      { permissionKey: "events.update", scopeType: "CITY" },
      { permissionKey: "tickets.manage", scopeType: "CITY" },
      { permissionKey: "media.upload", scopeType: "GLOBAL" },
    ]);
    await createRole("event_publisher", [
      { permissionKey: "events.read", scopeType: "GLOBAL" },
      { permissionKey: "events.publish", scopeType: "GLOBAL" },
      { permissionKey: "events.archive", scopeType: "GLOBAL" },
    ]);
    await createRole("event_reader", [{ permissionKey: "events.read", scopeType: "GLOBAL" }]);
    await createRole("content_writer", [
      { permissionKey: "cms.read", scopeType: "GLOBAL" },
      { permissionKey: "cms.manage", scopeType: "GLOBAL" },
      { permissionKey: "media.upload", scopeType: "GLOBAL" },
    ]);
    await createRole("content_publisher", [
      { permissionKey: "cms.read", scopeType: "GLOBAL" },
      { permissionKey: "cms.publish", scopeType: "GLOBAL" },
    ]);
    await onboard(editor, "Event Editor", "jaipur_event_editor", ids.jaipur);
    await onboard(publisher, "Event Publisher", "event_publisher");
    await onboard(reader, "Event Reader", "event_reader");
    await onboard(writer, "Content Writer", "content_writer");
    await onboard(cmsPublisher, "Content Publisher", "content_publisher");
  });

  it("guards reference data: readers may list, only catalogue managers may change, others get 403", async () => {
    expectOk(await api.get("/admin/categories", reader.accessToken));
    expectOk(await api.get("/admin/venues", editor.accessToken));
    expectError(
      await api.post("/admin/categories", { name: "Sneaky" }, reader.accessToken),
      403,
      "FORBIDDEN",
    );
    expectError(await api.get("/admin/categories", writer.accessToken), 403, "FORBIDDEN");
    expectError(await api.get("/admin/categories"), 401, "UNAUTHENTICATED");
    const denied = await prisma.client.adminAuditLog.findFirst({
      where: { action: "access.denied", actorStaffId: writer.id },
    });
    assert.ok(denied, "denied reference reads are audited");
  });

  it("verifies uploads from their bytes and serves them publicly", async () => {
    const cover = expectOk(await upload(editor.accessToken, pngBytes(1600, 900, 2048)), 201);
    assert.deepEqual(
      [cover.mimeType, cover.width, cover.height, cover.originalName],
      ["image/png", 1600, 900, "cover.png"],
    );
    ids.cover = cover.id;
    ids.photo = expectOk(
      await upload(
        editor.accessToken,
        jpegBytes(1200, 800),
        "image/jpeg",
        "?fileName=crowd.jpg&altText=Crowd",
      ),
      201,
    ).id;

    expectError(await upload(editor.accessToken, SVG_BYTES, "image/png"), 422, "VALIDATION_FAILED", "file");
    expectError(await upload(editor.accessToken, GIF_BYTES, "image/png"), 422, "VALIDATION_FAILED", "file");
    expectError(await upload(editor.accessToken, pngBytes(30_000, 10)), 422, "VALIDATION_FAILED", "file");
    expectError(
      await upload(editor.accessToken, pngBytes(100, 100, MEDIA_MAX_BYTES + 1)),
      413,
      "PAYLOAD_TOO_LARGE",
    );
    expectError(
      await upload(editor.accessToken, pngBytes(10, 10), "text/plain"),
      415,
      "UNSUPPORTED_MEDIA_TYPE",
    );
    expectError(await upload(reader.accessToken, pngBytes(10, 10)), 403, "FORBIDDEN");
    // Raw bodies are accepted on the upload route only.
    const elsewhere = await fetch(`${api.baseUrl}/api/v1/admin/events`, {
      method: "POST",
      headers: { Authorization: `Bearer ${editor.accessToken}`, "Content-Type": "image/png" },
      body: new Uint8Array(pngBytes(10, 10)),
    });
    assert.equal(elsewhere.status, 415);

    const file = await fetch(`${api.baseUrl}${cover.url as string}`);
    assert.equal(file.status, 200);
    assert.equal(file.headers.get("content-type"), "image/png");
    assert.equal(file.headers.get("x-content-type-options"), "nosniff");
    assert.match(file.headers.get("cache-control") ?? "", /immutable/);
    assert.equal(Buffer.from(await file.arrayBuffer()).length, 2048);
    assert.equal(
      (await fetch(`${api.baseUrl}/api/v1/public/media/00000000-0000-4000-8000-000000000000`)).status,
      404,
    );

    expectOk(await patch(`/admin/media/${ids.cover}`, { altText: "Stage at dusk" }, editor.accessToken));
    const library = expectOk(await api.get("/admin/media", writer.accessToken)) as unknown as unknown[];
    assert.equal(library.length, 2);
  });

  it("creates events in scope only, validating dates, venue, capacity and references", async () => {
    const base = {
      title: "Jaipur Sunset Sessions",
      summary: "An evening of live music on the lawns.",
      categoryId: ids.live,
      cityId: ids.jaipur,
      venueId: ids.amber,
      startsAt: START,
      endsAt: END,
      capacity: 400,
      tagIds: [ids.tagOutdoor],
    };
    const token = editor.accessToken;
    expectError(
      await api.post("/admin/events", { ...base, endsAt: START }, token),
      422,
      "VALIDATION_FAILED",
      "endsAt",
    );
    expectError(
      await api.post("/admin/events", { ...base, startsAt: iso(-DAY), endsAt: iso(-DAY + 3_600_000) }, token),
      422,
      "VALIDATION_FAILED",
      "startsAt",
    );
    expectError(
      await api.post("/admin/events", { ...base, venueId: ids.lakeside }, token),
      422,
      "VALIDATION_FAILED",
      "venueId",
    );
    expectError(
      await api.post("/admin/events", { ...base, capacity: 900 }, token),
      422,
      "VALIDATION_FAILED",
      "capacity",
    );
    expectError(
      await api.post("/admin/events", { ...base, tagIds: ["00000000-0000-4000-8000-000000000000"] }, token),
      422,
      "VALIDATION_FAILED",
      "tagIds",
    );
    expectError(
      await api.post("/admin/events", { ...base, cityId: ids.udaipur, venueId: ids.lakeside }, token),
      403,
      "FORBIDDEN",
      "OUT_OF_SCOPE",
    );
    expectError(await api.post("/admin/events", base, reader.accessToken), 403, "FORBIDDEN");

    const event = expectOk(await api.post("/admin/events", base, token), 201);
    assert.equal(event.status, "DRAFT");
    assert.equal(event.slug, "jaipur-sunset-sessions");
    assert.equal(event.timezone, "Asia/Kolkata");
    assert.equal(event.version, 1);
    assert.deepEqual(
      event.tags.map((tag: { id: string }) => tag.id),
      [ids.tagOutdoor],
    );
    ids.event = event.id;

    // The Super Admin's Udaipur event is invisible to the Jaipur editor.
    ids.udaipurEvent = expectOk(
      await api.post(
        "/admin/events",
        { ...base, cityId: ids.udaipur, venueId: ids.lakeside, tagIds: [] },
        sa.accessToken,
      ),
      201,
    ).id;
    const listed = expectOk(await api.get("/admin/events", token)) as unknown as { id: string }[];
    assert.deepEqual(
      listed.map((row) => row.id),
      [ids.event],
    );
    expectError(await api.get(`/admin/events/${ids.udaipurEvent}`, token), 404, "NOT_FOUND");
    expectError(
      await patch(`/admin/events/${ids.udaipurEvent}`, { title: "Mine now", version: 1 }, token),
      404,
      "NOT_FOUND",
    );
    const all = expectOk(await api.get("/admin/events", reader.accessToken)) as unknown as unknown[];
    assert.equal(all.length, 2);
  });

  it("configures ticket types with price, quantity, order-limit and sales-window rules", async () => {
    const path = `/admin/events/${ids.event}/ticket-types`;
    const general = { name: "General", kind: "GENERAL", priceMinor: 49_900, capacity: 300 };
    expectError(await api.post(path, general, reader.accessToken), 403, "FORBIDDEN");
    const created = expectOk(await api.post(path, general, editor.accessToken), 201);
    assert.equal(created.priceMinor, 49_900);
    assert.equal(created.currency, "INR");
    ids.general = created.id;

    expectError(
      await api.post(
        path,
        { name: "VIP", kind: "VIP", priceMinor: 149_900, capacity: 200 },
        editor.accessToken,
      ),
      422,
      "VALIDATION_FAILED",
      "capacity",
    );
    expectError(
      await api.post(
        path,
        { name: "Guest", kind: "COMPLIMENTARY", priceMinor: 100, capacity: 10 },
        editor.accessToken,
      ),
      422,
      "VALIDATION_FAILED",
      "priceMinor",
    );
    expectError(
      await api.post(
        path,
        { ...general, name: "Late", capacity: 50, salesEndAt: iso(40 * DAY) },
        editor.accessToken,
      ),
      422,
      "VALIDATION_FAILED",
      "salesEndAt",
    );
    expectError(
      await api.post(
        path,
        { ...general, name: "Odd", capacity: 50, minPerOrder: 5, maxPerOrder: 2 },
        editor.accessToken,
      ),
      422,
      "VALIDATION_FAILED",
      "maxPerOrder",
    );
    ids.vip = expectOk(
      await api.post(
        path,
        { name: "VIP", kind: "VIP", priceMinor: 149_900, capacity: 100, maxPerOrder: 4 },
        editor.accessToken,
      ),
      201,
    ).id;
    // The event capacity cannot drop below what the active ticket types offer.
    const event = expectOk(await api.get(`/admin/events/${ids.event}`, editor.accessToken));
    expectError(
      await patch(
        `/admin/events/${ids.event}`,
        { capacity: 350, version: event.version },
        editor.accessToken,
      ),
      422,
      "VALIDATION_FAILED",
      "capacity",
    );
  });

  it("replaces the schedule and gallery, with optimistic concurrency", async () => {
    let event = expectOk(await api.get(`/admin/events/${ids.event}`, editor.accessToken));
    const start = Date.parse(START);
    const session = (offsetHours: number, hours: number, title: string) => ({
      title,
      startsAt: new Date(start + offsetHours * 3_600_000).toISOString(),
      endsAt: new Date(start + (offsetHours + hours) * 3_600_000).toISOString(),
    });
    expectError(
      await put(
        `/admin/events/${ids.event}/schedule`,
        { version: event.version, items: [session(3, 2, "Too late")] },
        editor.accessToken,
      ),
      422,
      "VALIDATION_FAILED",
    );
    event = expectOk(
      await put(
        `/admin/events/${ids.event}/schedule`,
        { version: event.version, items: [session(0, 1, "Opening act"), session(1, 3, "Headliner")] },
        editor.accessToken,
      ),
    );
    assert.equal(event.schedules.length, 2);
    expectError(
      await put(
        `/admin/events/${ids.event}/schedule`,
        { version: event.version - 1, items: [] },
        editor.accessToken,
      ),
      409,
      "CONFLICT",
      "STALE_VERSION",
    );

    expectError(
      await put(
        `/admin/events/${ids.event}/gallery`,
        { version: event.version, items: [{ kind: "VIDEO", videoUrl: "http://evil.example/x" }] },
        editor.accessToken,
      ),
      422,
      "VALIDATION_FAILED",
    );
    expectError(
      await put(
        `/admin/events/${ids.event}/gallery`,
        {
          version: event.version,
          items: [{ kind: "IMAGE", mediaId: "00000000-0000-4000-8000-000000000000" }],
        },
        editor.accessToken,
      ),
      422,
      "VALIDATION_FAILED",
      "items",
    );
    event = expectOk(
      await put(
        `/admin/events/${ids.event}/gallery`,
        {
          version: event.version,
          items: [
            { kind: "IMAGE", mediaId: ids.photo, caption: "Last year" },
            { kind: "VIDEO", videoUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" },
          ],
        },
        editor.accessToken,
      ),
    );
    assert.deepEqual(
      event.gallery.map((item: { kind: string }) => item.kind),
      ["IMAGE", "VIDEO"],
    );
  });

  it("runs the publishing workflow: readiness, review, reject, publish, live edits, unpublish, archive", async () => {
    let event = expectOk(await api.get(`/admin/events/${ids.event}`, editor.accessToken));
    const go = (action: string, body: Record<string, unknown>, user: StaffUser) =>
      api.post(`/admin/events/${ids.event}/${action}`, body, user.accessToken);

    // Not ready: no description, no cover.
    assert.deepEqual(event.readiness.map((problem: { field: string }) => problem.field).sort(), [
      "coverMediaId",
      "description",
    ]);
    expectError(
      await go("submit-review", { version: event.version }, editor),
      422,
      "VALIDATION_FAILED",
      "NOT_READY",
    );
    event = expectOk(
      await patch(
        `/admin/events/${ids.event}`,
        {
          version: event.version,
          coverMediaId: ids.cover,
          description: "Three hours of live music as the sun sets over the Aravalli hills, with food stalls.",
          seoTitle: "Jaipur Sunset Sessions | Live music",
        },
        editor.accessToken,
      ),
    );
    assert.deepEqual(event.readiness, []);

    event = expectOk(await go("submit-review", { version: event.version }, editor));
    assert.equal(event.status, "IN_REVIEW");
    expectError(
      await patch(
        `/admin/events/${ids.event}`,
        { title: "Changed", version: event.version },
        editor.accessToken,
      ),
      409,
      "INVALID_TRANSITION",
    );
    expectError(await go("publish", { version: event.version }, editor), 403, "FORBIDDEN");
    expectError(
      await go("reject", { version: event.version }, publisher),
      422,
      "VALIDATION_FAILED",
      "reason",
    );
    event = expectOk(
      await go(
        "reject",
        { version: event.version, reason: "Add the age policy to the description" },
        publisher,
      ),
    );
    assert.equal(event.status, "DRAFT");
    event = expectOk(await go("submit-review", { version: event.version }, editor));
    expectError(
      await go("archive", { version: event.version, reason: REASON }, publisher),
      409,
      "INVALID_TRANSITION",
    );
    event = expectOk(await go("publish", { version: event.version }, publisher));
    assert.equal(event.status, "PUBLISHED");
    assert.ok(event.publishedAt);

    // Live: an editor without events.publish cannot change content; ticket changes need tickets.manage.
    expectError(
      await patch(
        `/admin/events/${ids.event}`,
        { title: "Sneaky edit", version: event.version },
        editor.accessToken,
      ),
      403,
      "FORBIDDEN",
      "LIVE_EDIT_REQUIRES_PUBLISH",
    );
    expectOk(
      await patch(
        `/admin/events/${ids.event}/ticket-types/${ids.general}`,
        { priceMinor: 59_900 },
        editor.accessToken,
      ),
    );
    expectOk(
      await patch(
        `/admin/events/${ids.event}/ticket-types/${ids.vip}`,
        { isActive: false },
        editor.accessToken,
      ),
    );
    expectError(
      await patch(
        `/admin/events/${ids.event}/ticket-types/${ids.general}`,
        { isActive: false },
        editor.accessToken,
      ),
      422,
      "VALIDATION_FAILED",
      "ticketTypes",
    );
    event = expectOk(await api.get(`/admin/events/${ids.event}`, sa.accessToken));
    expectError(
      await patch(`/admin/events/${ids.event}`, { venueId: null, version: event.version }, sa.accessToken),
      422,
      "VALIDATION_FAILED",
      "venueId",
    );
    event = expectOk(
      await patch(
        `/admin/events/${ids.event}`,
        { title: "Jaipur Sunset Sessions 2027", version: event.version },
        sa.accessToken,
      ),
    );

    // Public view of the live event.
    const listing = await api.get("/public/events");
    const cards = expectOk(listing) as unknown as {
      slug: string;
      fromPriceMinor: number;
      coverUrl: string;
    }[];
    assert.deepEqual(
      cards.map((card) => card.slug),
      ["jaipur-sunset-sessions"],
    );
    assert.equal(cards[0]!.fromPriceMinor, 59_900);
    assert.equal(listing.body.meta.nextCursor, null);
    const detail = expectOk(await api.get("/public/events/jaipur-sunset-sessions"));
    assert.equal(detail.title, "Jaipur Sunset Sessions 2027");
    // Both public views carry the id that POST /public/bookings takes as eventId (Phase 12).
    assert.equal(detail.id, ids.event);
    assert.ok((cards as unknown as { id: string }[]).some((card) => card.id === ids.event));
    assert.deepEqual(
      detail.ticketTypes.map((ticket: { name: string }) => ticket.name),
      ["General"],
    );
    assert.equal(detail.seo.canonicalPath, "/events/jaipur-sunset-sessions");
    assert.equal(detail.venue.pin, "302001");
    for (const staffField of ["version", "createdById", "updatedById", "status"]) {
      assert.equal(staffField in detail, false, `public detail leaks ${staffField}`);
    }
    expectOk(await api.get(`/public/events?city=jaipur&category=music&q=sunset&priceMax=60000`));
    assert.equal((expectOk(await api.get("/public/events?city=udaipur")) as unknown as unknown[]).length, 0);
    assert.equal((expectOk(await api.get("/public/events?priceMax=1000")) as unknown as unknown[]).length, 0);
    expectError(await api.get("/public/events?cursor=not-a-cursor"), 400, "BAD_REQUEST");

    // Unpublish (reason), then archive; archived events are read-only and gone from the public API.
    expectError(
      await go("unpublish", { version: event.version }, publisher),
      422,
      "VALIDATION_FAILED",
      "reason",
    );
    event = expectOk(
      await go("unpublish", { version: event.version, reason: "Venue booking under review" }, publisher),
    );
    expectError(await api.get("/public/events/jaipur-sunset-sessions"), 404, "NOT_FOUND");
    event = expectOk(
      await go("archive", { version: event.version, reason: "Cancelled before sales" }, publisher),
    );
    assert.equal(event.status, "ARCHIVED");
    expectError(
      await patch(`/admin/events/${ids.event}`, { title: "Back", version: event.version }, sa.accessToken),
      409,
      "INVALID_TRANSITION",
    );
    expectError(
      await api.post(
        `/admin/events/${ids.event}/ticket-types`,
        { name: "Extra", kind: "GENERAL", priceMinor: 1, capacity: 1 },
        sa.accessToken,
      ),
      409,
      "INVALID_TRANSITION",
    );
  });

  it("keeps a status and audit history for every change", async () => {
    const history = expectOk(await api.get(`/admin/events/${ids.event}/history`, reader.accessToken));
    assert.deepEqual(
      [...history.statusHistory].reverse().map((entry: { toStatus: string }) => entry.toStatus),
      ["DRAFT", "IN_REVIEW", "DRAFT", "IN_REVIEW", "PUBLISHED", "UNPUBLISHED", "ARCHIVED"],
    );
    const actions = (history.audit as { action: string; reason: string | null }[]).map(
      (entry) => entry.action,
    );
    for (const action of [
      "event.created",
      "event.ticket_type_created",
      "event.schedule_replaced",
      "event.gallery_replaced",
      "event.updated",
      "event.submit",
      "event.reject",
      "event.publish",
      "event.ticket_price_changed",
      "event.unpublish",
      "event.archive",
    ]) {
      assert.ok(actions.includes(action), `missing ${action}`);
    }
    const priceChange = (history.audit as { action: string; before: any; after: any }[]).find(
      (entry) => entry.action === "event.ticket_price_changed",
    );
    assert.deepEqual([priceChange!.before.priceMinor, priceChange!.after.priceMinor], [49_900, 59_900]);
    const archived = (history.audit as { action: string; reason: string | null }[]).find(
      (entry) => entry.action === "event.archive",
    );
    assert.equal(archived!.reason, "Cancelled before sales");
    expectError(
      await api.get(`/admin/events/${ids.udaipurEvent}/history`, editor.accessToken),
      404,
      "NOT_FOUND",
    );
  });

  it("duplicates an event into a new draft with its schedule, gallery, tags and ticket types", async () => {
    const copy = expectOk(
      await api.post(`/admin/events/${ids.event}/duplicate`, {}, editor.accessToken),
      201,
    );
    assert.equal(copy.status, "DRAFT");
    assert.equal(copy.slug, "jaipur-sunset-sessions-copy");
    assert.equal(copy.ticketTypes.length, 2);
    assert.equal(copy.schedules.length, 2);
    assert.equal(copy.gallery.length, 2);
    expectError(
      await api.post(`/admin/events/${ids.udaipurEvent}/duplicate`, {}, editor.accessToken),
      404,
      "NOT_FOUND",
    );
  });

  it("runs the CMS lifecycle with separate write and publish rights", async () => {
    const page = expectOk(
      await api.post(
        "/admin/cms/pages",
        { kind: "POLICY", title: "Privacy Policy", summary: "How we use data." },
        writer.accessToken,
      ),
      201,
    );
    assert.equal(page.slug, "privacy-policy");
    assert.equal(page.status, "DRAFT");
    expectError(
      await api.post(`/admin/cms/pages/${page.id}/publish`, { version: page.version }, writer.accessToken),
      403,
      "FORBIDDEN",
    );
    expectError(
      await api.post(
        `/admin/cms/pages/${page.id}/publish`,
        { version: page.version },
        cmsPublisher.accessToken,
      ),
      422,
      "VALIDATION_FAILED",
      "body",
    );
    const edited = expectOk(
      await patch(
        `/admin/cms/pages/${page.id}`,
        { body: "## Privacy\n\nWe collect only what we need.", version: page.version },
        writer.accessToken,
      ),
    );
    const live = expectOk(
      await api.post(
        `/admin/cms/pages/${page.id}/publish`,
        { version: edited.version },
        cmsPublisher.accessToken,
      ),
    );
    assert.equal(live.status, "PUBLISHED");
    const policy = expectOk(await api.get("/public/policies/privacy-policy"));
    assert.equal(policy.seo.canonicalPath, "/policies/privacy-policy");
    expectError(await api.get("/public/pages/privacy-policy"), 404, "NOT_FOUND");
    expectError(
      await patch(
        `/admin/cms/pages/${page.id}`,
        { title: "Edited live", version: live.version },
        writer.accessToken,
      ),
      403,
      "FORBIDDEN",
      "LIVE_EDIT_REQUIRES_PUBLISH",
    );
    expectError(
      await api.post(
        `/admin/cms/pages/${page.id}/unpublish`,
        { version: live.version },
        cmsPublisher.accessToken,
      ),
      422,
      "VALIDATION_FAILED",
      "reason",
    );
    expectError(
      await api.post("/admin/cms/pages", { kind: "POLICY", title: "Privacy Policy" }, writer.accessToken),
      409,
      "ALREADY_EXISTS",
      "slug",
    );

    const testimonial = expectOk(
      await api.post(
        "/admin/cms/testimonials",
        { authorName: "Asha R.", quote: "The best evening of the year!" },
        writer.accessToken,
      ),
      201,
    );
    expectError(
      await api.post(
        `/admin/cms/testimonials/${testimonial.id}/publish`,
        { version: testimonial.version },
        cmsPublisher.accessToken,
      ),
      422,
      "VALIDATION_FAILED",
      "consentConfirmed",
    );
    const consented = expectOk(
      await patch(
        `/admin/cms/testimonials/${testimonial.id}`,
        { consentConfirmed: true, version: testimonial.version },
        writer.accessToken,
      ),
    );
    expectOk(
      await api.post(
        `/admin/cms/testimonials/${testimonial.id}/publish`,
        { version: consented.version },
        cmsPublisher.accessToken,
      ),
    );
    assert.equal((expectOk(await api.get("/public/testimonials")) as unknown as unknown[]).length, 1);

    expectError(
      await api.post(
        "/admin/cms/banners",
        { title: "Hero", mediaId: ids.cover, placement: "HOME_HERO", linkUrl: "javascript:alert(1)" },
        writer.accessToken,
      ),
      422,
      "VALIDATION_FAILED",
      "linkUrl",
    );
    expectError(
      await api.post(
        "/admin/cms/banners",
        {
          title: "Hero",
          mediaId: ids.cover,
          placement: "HOME_HERO",
          startsAt: iso(2 * DAY),
          endsAt: iso(DAY),
        },
        writer.accessToken,
      ),
      422,
      "VALIDATION_FAILED",
      "endsAt",
    );
    const now = expectOk(
      await api.post(
        "/admin/cms/banners",
        { title: "Season opens", mediaId: ids.cover, placement: "HOME_HERO", linkUrl: "/events" },
        writer.accessToken,
      ),
      201,
    );
    const later = expectOk(
      await api.post(
        "/admin/cms/banners",
        { title: "Coming soon", mediaId: ids.cover, placement: "HOME_HERO", startsAt: iso(DAY) },
        writer.accessToken,
      ),
      201,
    );
    for (const banner of [now, later]) {
      expectOk(
        await api.post(
          `/admin/cms/banners/${banner.id}/publish`,
          { version: banner.version },
          cmsPublisher.accessToken,
        ),
      );
    }
    const shown = expectOk(await api.get("/public/banners?placement=HOME_HERO")) as unknown as {
      title: string;
    }[];
    assert.deepEqual(
      shown.map((banner) => banner.title),
      ["Season opens"],
    );

    const faq = expectOk(
      await api.post(
        "/admin/cms/faqs",
        { question: "Is parking available?", answer: "Yes, free parking on site." },
        writer.accessToken,
      ),
      201,
    );
    expectOk(
      await api.post(`/admin/cms/faqs/${faq.id}/publish`, { version: faq.version }, cmsPublisher.accessToken),
    );
    assert.equal((expectOk(await api.get("/public/faqs")) as unknown as unknown[]).length, 1);

    expectError(await api.get("/admin/cms/pages", reader.accessToken), 403, "FORBIDDEN");
    const history = expectOk(
      await api.get(`/admin/cms/pages/${page.id}/history`, cmsPublisher.accessToken),
    ) as unknown as { action: string }[];
    assert.deepEqual(history.map((entry) => entry.action).reverse(), [
      "cms_page.created",
      "cms_page.updated",
      "cms_page.publish",
    ]);
  });

  it("publishes only finished content on the public API, with no authentication and no staff fields", async () => {
    const cities = expectOk(await api.get("/public/cities")) as unknown as Record<string, unknown>[];
    assert.deepEqual(cities.map((city) => city.name).sort(), ["Jaipur", "Udaipur"]);
    assert.equal("isActive" in cities[0]!, false);
    expectOk(await patch(`/admin/cities/${ids.udaipur}`, { isActive: false }, sa.accessToken));
    assert.deepEqual(
      (expectOk(await api.get("/public/cities")) as unknown as { name: string }[]).map((city) => city.name),
      ["Jaipur"],
    );
    const categories = expectOk(await api.get("/public/categories")) as unknown as {
      slug: string;
      children: unknown[];
    }[];
    assert.equal(categories.find((category) => category.slug === "music")?.children.length, 1);
    // Drafts never appear: the duplicated draft and the Udaipur draft exist but are not public.
    assert.equal((expectOk(await api.get("/public/events")) as unknown as unknown[]).length, 0);
    expectError(await api.get("/public/events/jaipur-sunset-sessions-copy"), 404, "NOT_FOUND");
    // An inactive city cannot take new events.
    expectError(
      await api.post(
        "/admin/events",
        {
          title: "Lake Night",
          summary: "Music by the lake at night.",
          categoryId: ids.live,
          cityId: ids.udaipur,
          startsAt: START,
          endsAt: END,
        },
        sa.accessToken,
      ),
      422,
      "VALIDATION_FAILED",
      "cityId",
    );
  });
});

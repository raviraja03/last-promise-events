import { Injectable } from "@nestjs/common";

import type { Principal, RequestContext } from "../../common/auth/index.js";
import {
  alreadyExists,
  ApiException,
  ErrorCode,
  invalidFields,
  invalidTransition,
  isUniqueViolation,
  staleVersion,
} from "../../common/http/index.js";
import { type PageQuery, pageWindow } from "../../common/pagination/index.js";
import { slugify } from "../../common/text/index.js";
import { Prisma, PrismaService, type PrismaTx } from "../../infrastructure/prisma/index.js";
import { AuditService } from "../audit/index.js";
import { CatalogueService } from "../catalogue/index.js";
import { mediaView, MediaService } from "../media/index.js";
import { AuthzService, type ScopeFilter } from "../rbac/index.js";
import {
  EDITABLE_STATUSES,
  type EventAction,
  type EventStatus,
  readinessProblems,
  TRANSITIONS,
} from "./event-rules.js";

/** Longest event (start to end). A sanity bound for multi-day festivals, not a business rule. */
export const MAX_EVENT_DAYS = 31;

export interface EventFields {
  slug?: string;
  title: string;
  summary: string;
  description?: string;
  categoryId: string;
  cityId: string;
  venueId?: string | null;
  timezone?: string;
  startsAt: Date;
  endsAt: Date;
  capacity?: number | null;
  coverMediaId?: string | null;
  seoTitle?: string | null;
  seoDescription?: string | null;
  tagIds?: string[];
}

export interface ScheduleItem {
  title: string;
  description?: string | null;
  startsAt: Date;
  endsAt: Date;
}

export type GalleryItem =
  | { kind: "IMAGE"; mediaId: string; caption?: string | null }
  | { kind: "VIDEO"; videoUrl: string; caption?: string | null };

export interface EventListQuery extends PageQuery {
  q?: string;
  status?: EventStatus[];
  cityId?: string;
  categoryId?: string;
  startsFrom?: Date;
  startsTo?: Date;
}

const DETAIL_INCLUDE = {
  category: true,
  city: true,
  venue: true,
  cover: true,
  schedules: { orderBy: [{ startsAt: "asc" }, { sortOrder: "asc" }] },
  media: { include: { media: true }, orderBy: [{ sortOrder: "asc" }] },
  tags: { include: { tag: true } },
  ticketTypes: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] },
} satisfies Prisma.CatalogueEventInclude;

type EventRow = Prisma.CatalogueEventGetPayload<{ include: typeof DETAIL_INCLUDE }>;

export function ticketTypeView(row: EventRow["ticketTypes"][number]) {
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    description: row.description,
    priceMinor: Number(row.priceMinor),
    currency: row.currency,
    capacity: row.capacity,
    minPerOrder: row.minPerOrder,
    maxPerOrder: row.maxPerOrder,
    salesStartAt: row.salesStartAt,
    salesEndAt: row.salesEndAt,
    sortOrder: row.sortOrder,
    isActive: row.isActive,
    /** Phase 7 (D25): seats in unpaid holds, seats sold, and what is left to book. */
    heldCount: row.heldCount,
    soldCount: row.soldCount,
    available: row.capacity - row.heldCount - row.soldCount,
  };
}

function eventView(row: EventRow, now: Date) {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    summary: row.summary,
    description: row.description,
    status: row.status as EventStatus,
    timezone: row.timezone,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    capacity: row.capacity,
    seoTitle: row.seoTitle,
    seoDescription: row.seoDescription,
    publishedAt: row.publishedAt,
    archivedAt: row.archivedAt,
    version: row.version,
    createdById: row.createdById,
    updatedById: row.updatedById,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    category: { id: row.category.id, name: row.category.name, slug: row.category.slug },
    city: { id: row.city.id, name: row.city.name, slug: row.city.slug },
    venue: row.venue
      ? { id: row.venue.id, name: row.venue.name, slug: row.venue.slug, capacity: row.venue.capacity }
      : null,
    cover: row.cover ? mediaView(row.cover) : null,
    schedules: row.schedules.map((item) => ({
      id: item.id,
      title: item.title,
      description: item.description,
      startsAt: item.startsAt,
      endsAt: item.endsAt,
    })),
    gallery: row.media.map((item) => ({
      id: item.id,
      kind: item.kind as "IMAGE" | "VIDEO",
      caption: item.caption,
      media: item.media ? mediaView(item.media) : null,
      videoUrl: item.videoUrl,
    })),
    tags: row.tags.map((link) => ({ id: link.tag.id, name: link.tag.name, slug: link.tag.slug })),
    ticketTypes: row.ticketTypes.map(ticketTypeView),
    readiness: readinessProblems(row, now),
  };
}

/** Audit snapshot: the event's own fields (relations by ID), without timestamps. */
function snapshot(row: { [key: string]: unknown }): Record<string, unknown> {
  const keep = [
    "slug",
    "title",
    "summary",
    "categoryId",
    "cityId",
    "venueId",
    "timezone",
    "startsAt",
    "endsAt",
    "capacity",
    "coverMediaId",
    "seoTitle",
    "seoDescription",
    "status",
    "version",
  ];
  const out: Record<string, unknown> = Object.fromEntries(keep.map((key) => [key, row[key]]));
  if (typeof row.description === "string") out.descriptionLength = row.description.length;
  return out;
}

/** Prisma `where` for the area a scope filter allows (events: CITY by city, EVENT by id). */
export function eventScopeWhere(filter: ScopeFilter): Prisma.CatalogueEventWhereInput {
  const parts: Prisma.CatalogueEventWhereInput[] = [];
  if (!filter.allow.global) {
    const any: Prisma.CatalogueEventWhereInput[] = [];
    if (filter.allow.cityIds.length > 0) any.push({ cityId: { in: [...filter.allow.cityIds] } });
    if (filter.allow.eventIds.length > 0) any.push({ id: { in: [...filter.allow.eventIds] } });
    // A grant with no matching assignments covers nothing.
    parts.push(any.length > 0 ? { OR: any } : { id: { in: [] } });
  }
  if (filter.deny.global) parts.push({ id: { in: [] } });
  if (filter.deny.cityIds.length > 0) parts.push({ NOT: { cityId: { in: [...filter.deny.cityIds] } } });
  if (filter.deny.eventIds.length > 0) parts.push({ NOT: { id: { in: [...filter.deny.eventIds] } } });
  return parts.length > 0 ? { AND: parts } : {};
}

const resourceOf = (event: { id: string; cityId: string }) => ({ cityId: event.cityId, eventId: event.id });

/**
 * The catalogue event aggregate (Phase 5, D23): details, schedule, gallery, tags, ticket types and the
 * publishing workflow. Every change is scope-checked against the event's city and ID (ADR-007 §3),
 * version-checked (optimistic concurrency), recorded in the status history where the status changes,
 * and written to the audit trail in the same transaction.
 */
@Injectable()
export class EventsService {
  private readonly prisma: PrismaService;
  private readonly authz: AuthzService;
  private readonly audit: AuditService;
  private readonly catalogue: CatalogueService;
  private readonly media: MediaService;

  constructor(
    prisma: PrismaService,
    authz: AuthzService,
    audit: AuditService,
    catalogue: CatalogueService,
    media: MediaService,
  ) {
    this.prisma = prisma;
    this.authz = authz;
    this.audit = audit;
    this.catalogue = catalogue;
    this.media = media;
  }

  // ─── Reading ────────────────────────────────────────────────────────────────────────────────────

  async list(principal: Principal, query: EventListQuery) {
    const where: Prisma.CatalogueEventWhereInput = {
      AND: [
        eventScopeWhere(this.authz.scopeFilter(principal, "events.read")),
        query.status ? { status: { in: query.status } } : {},
        query.cityId ? { cityId: query.cityId } : {},
        query.categoryId
          ? { OR: [{ categoryId: query.categoryId }, { category: { parentId: query.categoryId } }] }
          : {},
        query.startsFrom ? { startsAt: { gte: query.startsFrom } } : {},
        query.startsTo ? { startsAt: { lte: query.startsTo } } : {},
        query.q
          ? {
              OR: [
                { title: { contains: query.q, mode: "insensitive" } },
                { summary: { contains: query.q, mode: "insensitive" } },
                { slug: { contains: query.q.toLowerCase() } },
                { tags: { some: { tag: { name: { contains: query.q, mode: "insensitive" } } } } },
              ],
            }
          : {},
      ],
    };
    const [rows, total] = await Promise.all([
      this.prisma.client.catalogueEvent.findMany({
        where,
        include: { category: true, city: true, venue: true, _count: { select: { ticketTypes: true } } },
        orderBy: [{ startsAt: "asc" }, { id: "asc" }],
        ...pageWindow(query),
      }),
      this.prisma.client.catalogueEvent.count({ where }),
    ]);
    const items = rows.map((row) => ({
      id: row.id,
      slug: row.slug,
      title: row.title,
      status: row.status,
      startsAt: row.startsAt,
      endsAt: row.endsAt,
      timezone: row.timezone,
      category: { id: row.category.id, name: row.category.name },
      city: { id: row.city.id, name: row.city.name },
      venue: row.venue ? { id: row.venue.id, name: row.venue.name } : null,
      ticketTypeCount: row._count.ticketTypes,
      updatedAt: row.updatedAt,
      version: row.version,
    }));
    return { items, total };
  }

  private async loadRow(db: PrismaTx | PrismaService["client"], id: string): Promise<EventRow> {
    const row = await db.catalogueEvent.findUnique({ where: { id }, include: DETAIL_INCLUDE });
    if (!row) throw new ApiException(ErrorCode.NOT_FOUND);
    return row;
  }

  /** Loads an event and checks the caller may use `permission` on it (out of scope → 404). */
  private async loadScoped(
    db: PrismaTx | PrismaService["client"],
    principal: Principal,
    id: string,
    permission: string,
  ) {
    const row = await this.loadRow(db, id);
    this.authz.assertScope(principal, "events.read", resourceOf(row));
    if (permission !== "events.read") this.authz.assertScope(principal, permission, resourceOf(row));
    return row;
  }

  async detail(principal: Principal, id: string) {
    return eventView(await this.loadScoped(this.prisma.client, principal, id, "events.read"), new Date());
  }

  async history(principal: Principal, id: string) {
    await this.loadScoped(this.prisma.client, principal, id, "events.read");
    const [statusHistory, audit] = await Promise.all([
      this.prisma.client.eventStatusHistory.findMany({
        where: { eventId: id },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      }),
      this.audit.listForTarget("event", id),
    ]);
    return { statusHistory, audit };
  }

  // ─── Validation shared by create and update ─────────────────────────────────────────────────────

  /**
   * For creating in (or moving to) a city: nothing exists there yet to hide, so a city outside the
   * caller's scope is a 403 naming the field, not the 404 used for existing records.
   */
  private assertCityAllowed(principal: Principal, permission: string, cityId: string): void {
    const decision = this.authz.decide(principal, permission, { cityId });
    if (decision.allowed) return;
    throw new ApiException(ErrorCode.FORBIDDEN, {
      message: "You cannot create or move events in that city.",
      fields: { cityId: "Outside your access scope." },
      details: [{ path: "cityId", message: "outside your access scope", code: "OUT_OF_SCOPE" }],
    });
  }

  private assertDates(startsAt: Date, endsAt: Date, options: { requireFuture: boolean }): void {
    const problems: Record<string, string> = {};
    if (endsAt.getTime() <= startsAt.getTime()) problems.endsAt = "The event must end after it starts.";
    else if (endsAt.getTime() - startsAt.getTime() > MAX_EVENT_DAYS * 86_400_000) {
      problems.endsAt = `An event can last at most ${MAX_EVENT_DAYS} days.`;
    }
    if (options.requireFuture && startsAt.getTime() <= Date.now()) {
      problems.startsAt = "The event must start in the future.";
    }
    if (Object.keys(problems).length > 0) throw invalidFields(problems);
  }

  private assertCapacity(capacity: number | null, venueCapacity: number | null, ticketTotal: number): void {
    if (capacity !== null && venueCapacity !== null && capacity > venueCapacity) {
      throw invalidFields({ capacity: `The venue holds at most ${venueCapacity} people.` });
    }
    if (capacity !== null && ticketTotal > capacity) {
      throw invalidFields({
        capacity: `Active ticket types already offer ${ticketTotal} tickets; the capacity cannot be lower.`,
      });
    }
  }

  private async uniqueSlug(tx: PrismaTx, base: string): Promise<string> {
    const root = base.slice(0, 110).replace(/-+$/, "") || "event";
    for (let attempt = 0; attempt < 50; attempt += 1) {
      const candidate = attempt === 0 ? root : `${root}-${attempt + 1}`;
      if (!(await tx.catalogueEvent.findUnique({ where: { slug: candidate }, select: { id: true } }))) {
        return candidate;
      }
    }
    throw alreadyExists("slug", "Could not find a free slug; enter one.");
  }

  private async write<T>(run: (tx: PrismaTx) => Promise<T>): Promise<T> {
    try {
      return await this.prisma.client.$transaction(run);
    } catch (error) {
      if (isUniqueViolation(error))
        throw alreadyExists("slug", "That slug is already used by another event.");
      throw error;
    }
  }

  /** Bumps the version if it still matches; else someone else saved first (409 STALE_VERSION). */
  private async bump(
    tx: PrismaTx,
    principal: Principal,
    id: string,
    version: number,
    data: Prisma.CatalogueEventUncheckedUpdateManyInput = {},
  ): Promise<void> {
    const { count } = await tx.catalogueEvent.updateMany({
      where: { id, version },
      data: { ...data, version: { increment: 1 }, updatedById: principal.id },
    });
    if (count === 0) throw staleVersion();
  }

  /**
   * Content can change in DRAFT, PUBLISHED and UNPUBLISHED. Changing a live (PUBLISHED) event also
   * needs events.publish on it: otherwise an editor could alter public content without review.
   */
  private assertEditable(
    principal: Principal,
    row: { id: string; cityId: string; status: string },
    options: { live: "publisher" | "allowed" } = { live: "publisher" },
  ): void {
    if (!EDITABLE_STATUSES.includes(row.status as EventStatus)) {
      throw invalidTransition(row.status, "editing");
    }
    if (row.status === "PUBLISHED" && options.live === "publisher") {
      const decision = this.authz.decide(principal, "events.publish", resourceOf(row));
      if (!decision.allowed) {
        throw new ApiException(ErrorCode.FORBIDDEN, {
          message:
            "This event is live. Changing it needs the right to publish it; unpublish it or ask a publisher.",
          details: [{ path: "status", message: "live event", code: "LIVE_EDIT_REQUIRES_PUBLISH" }],
        });
      }
    }
  }

  // ─── Create, update, duplicate ──────────────────────────────────────────────────────────────────

  async create(principal: Principal, context: RequestContext, input: EventFields) {
    this.assertCityAllowed(principal, "events.create", input.cityId);
    const id = await this.write(async (tx) => {
      const refs = await this.catalogue.assertEventReferences(tx, {
        categoryId: input.categoryId,
        cityId: input.cityId,
        venueId: input.venueId ?? null,
      });
      this.assertDates(input.startsAt, input.endsAt, { requireFuture: true });
      this.assertCapacity(input.capacity ?? null, refs.venueCapacity, 0);
      await this.media.assertExists(tx, [input.coverMediaId], "coverMediaId");
      await this.catalogue.assertTags(tx, input.tagIds ?? []);
      const slug = input.slug ?? (await this.uniqueSlug(tx, slugify(input.title, 110)));
      if (slug.length < 2) throw invalidFields({ slug: "Enter a slug (the title has no usable letters)." });

      const created = await tx.catalogueEvent.create({
        data: {
          slug,
          title: input.title,
          summary: input.summary,
          description: input.description ?? "",
          categoryId: input.categoryId,
          cityId: input.cityId,
          venueId: input.venueId ?? null,
          timezone: input.timezone ?? refs.timezone,
          startsAt: input.startsAt,
          endsAt: input.endsAt,
          capacity: input.capacity ?? null,
          coverMediaId: input.coverMediaId ?? null,
          seoTitle: input.seoTitle ?? null,
          seoDescription: input.seoDescription ?? null,
          createdById: principal.id,
          updatedById: principal.id,
          tags: { create: [...new Set(input.tagIds ?? [])].map((tagId) => ({ tagId })) },
        },
      });
      await tx.eventStatusHistory.create({
        data: { eventId: created.id, fromStatus: null, toStatus: "DRAFT", actorId: principal.id },
      });
      await this.audit.record(
        context,
        {
          action: "event.created",
          targetType: "event",
          targetId: created.id,
          permissionKey: "events.create",
          after: { ...snapshot(created), tagIds: input.tagIds ?? [] },
        },
        tx,
      );
      return created.id;
    });
    return this.detail(principal, id);
  }

  async update(
    principal: Principal,
    context: RequestContext,
    id: string,
    input: Partial<EventFields> & { version: number },
  ) {
    await this.write(async (tx) => {
      const before = await this.loadScoped(tx, principal, id, "events.update");
      this.assertEditable(principal, before);
      if (input.cityId && input.cityId !== before.cityId) {
        // Moving an event to another city needs the right in the destination city too.
        this.assertCityAllowed(principal, "events.update", input.cityId);
      }
      const next = {
        categoryId: input.categoryId ?? before.categoryId,
        cityId: input.cityId ?? before.cityId,
        venueId: input.venueId === undefined ? before.venueId : input.venueId,
        startsAt: input.startsAt ?? before.startsAt,
        endsAt: input.endsAt ?? before.endsAt,
        capacity: input.capacity === undefined ? before.capacity : input.capacity,
      };
      const refs = await this.catalogue.assertEventReferences(tx, next, {
        categoryId: before.categoryId,
        cityId: before.cityId,
        venueId: before.venueId,
      });
      const datesChanged =
        next.startsAt.getTime() !== before.startsAt.getTime() ||
        next.endsAt.getTime() !== before.endsAt.getTime();
      this.assertDates(next.startsAt, next.endsAt, { requireFuture: datesChanged });
      if (datesChanged) {
        const outside = before.schedules.filter(
          (item) => item.startsAt < next.startsAt || item.endsAt > next.endsAt,
        );
        if (outside.length > 0) {
          throw invalidFields({
            startsAt: "Some schedule sessions fall outside the new dates; adjust them first.",
          });
        }
      }
      const ticketTotal = before.ticketTypes
        .filter((t) => t.isActive)
        .reduce((sum, t) => sum + t.capacity, 0);
      this.assertCapacity(next.capacity, refs.venueCapacity, ticketTotal);
      if (input.coverMediaId) await this.media.assertExists(tx, [input.coverMediaId], "coverMediaId");
      if (input.tagIds) await this.catalogue.assertTags(tx, input.tagIds);

      const { version, tagIds, ...fields } = input;
      await this.bump(tx, principal, id, version, fields);
      if (tagIds) {
        await tx.eventTagLink.deleteMany({ where: { eventId: id } });
        await tx.eventTagLink.createMany({
          data: [...new Set(tagIds)].map((tagId) => ({ eventId: id, tagId })),
        });
      }
      const after = await this.loadRow(tx, id);
      // A live event must stay publishable: an edit cannot remove what publishing required.
      if (after.status === "PUBLISHED") {
        const problems = readinessProblems(after, new Date()).filter(
          (p) => p.field !== "startsAt" || datesChanged,
        );
        if (problems.length > 0) {
          throw invalidFields(
            Object.fromEntries(problems.map((p) => [p.field, p.message])),
            "A published event must stay complete. Unpublish it first to make this change.",
          );
        }
      }
      await this.audit.record(
        context,
        {
          action: "event.updated",
          targetType: "event",
          targetId: id,
          permissionKey: "events.update",
          before: { ...snapshot(before), tagIds: before.tags.map((t) => t.tagId) },
          after: { ...snapshot(after), tagIds: after.tags.map((t) => t.tagId) },
        },
        tx,
      );
    });
    return this.detail(principal, id);
  }

  async replaceSchedule(
    principal: Principal,
    context: RequestContext,
    id: string,
    input: { version: number; items: ScheduleItem[] },
  ) {
    await this.prisma.client.$transaction(async (tx) => {
      const before = await this.loadScoped(tx, principal, id, "events.update");
      this.assertEditable(principal, before);
      const problems: Record<string, string> = {};
      input.items.forEach((item, index) => {
        if (item.endsAt <= item.startsAt)
          problems[`items.${index}.endsAt`] = "A session must end after it starts.";
        else if (item.startsAt < before.startsAt || item.endsAt > before.endsAt) {
          problems[`items.${index}.startsAt`] = "Sessions must fall within the event's start and end.";
        }
      });
      if (Object.keys(problems).length > 0) throw invalidFields(problems);
      await this.bump(tx, principal, id, input.version);
      await tx.eventSchedule.deleteMany({ where: { eventId: id } });
      await tx.eventSchedule.createMany({
        data: input.items.map((item, index) => ({
          eventId: id,
          title: item.title,
          description: item.description ?? null,
          startsAt: item.startsAt,
          endsAt: item.endsAt,
          sortOrder: index,
        })),
      });
      await this.audit.record(
        context,
        {
          action: "event.schedule_replaced",
          targetType: "event",
          targetId: id,
          permissionKey: "events.update",
          before: before.schedules.map(({ title, startsAt, endsAt }) => ({ title, startsAt, endsAt })),
          after: input.items.map(({ title, startsAt, endsAt }) => ({ title, startsAt, endsAt })),
        },
        tx,
      );
    });
    return this.detail(principal, id);
  }

  async replaceGallery(
    principal: Principal,
    context: RequestContext,
    id: string,
    input: { version: number; items: GalleryItem[] },
  ) {
    await this.prisma.client.$transaction(async (tx) => {
      const before = await this.loadScoped(tx, principal, id, "events.update");
      this.assertEditable(principal, before);
      await this.media.assertExists(
        tx,
        input.items.map((item) => (item.kind === "IMAGE" ? item.mediaId : null)),
        "items",
      );
      await this.bump(tx, principal, id, input.version);
      await tx.eventMedia.deleteMany({ where: { eventId: id } });
      await tx.eventMedia.createMany({
        data: input.items.map((item, index) => ({
          eventId: id,
          kind: item.kind,
          mediaId: item.kind === "IMAGE" ? item.mediaId : null,
          videoUrl: item.kind === "VIDEO" ? item.videoUrl : null,
          caption: item.caption ?? null,
          sortOrder: index,
        })),
      });
      await this.audit.record(
        context,
        {
          action: "event.gallery_replaced",
          targetType: "event",
          targetId: id,
          permissionKey: "events.update",
          before: before.media.map(({ kind, mediaId, videoUrl }) => ({ kind, mediaId, videoUrl })),
          after: input.items,
        },
        tx,
      );
    });
    return this.detail(principal, id);
  }

  /** EVT-01: a new DRAFT copying details, schedule, gallery, tags and ticket types. */
  async duplicate(principal: Principal, context: RequestContext, id: string) {
    const newId = await this.write(async (tx) => {
      const source = await this.loadScoped(tx, principal, id, "events.read");
      this.assertCityAllowed(principal, "events.create", source.cityId);
      await this.catalogue.assertEventReferences(tx, source);
      const slug = await this.uniqueSlug(tx, `${source.slug.slice(0, 100)}-copy`);
      const created = await tx.catalogueEvent.create({
        data: {
          slug,
          title: `${source.title} (copy)`.slice(0, 160),
          summary: source.summary,
          description: source.description,
          categoryId: source.categoryId,
          cityId: source.cityId,
          venueId: source.venueId,
          timezone: source.timezone,
          startsAt: source.startsAt,
          endsAt: source.endsAt,
          capacity: source.capacity,
          coverMediaId: source.coverMediaId,
          seoTitle: source.seoTitle,
          seoDescription: source.seoDescription,
          createdById: principal.id,
          updatedById: principal.id,
          tags: { create: source.tags.map((link) => ({ tagId: link.tagId })) },
          schedules: {
            create: source.schedules.map(({ title, description, startsAt, endsAt, sortOrder }) => ({
              title,
              description,
              startsAt,
              endsAt,
              sortOrder,
            })),
          },
          media: {
            create: source.media.map(({ kind, mediaId, videoUrl, caption, sortOrder }) => ({
              kind,
              mediaId,
              videoUrl,
              caption,
              sortOrder,
            })),
          },
          ticketTypes: {
            create: source.ticketTypes.map((ticket) => ({
              name: ticket.name,
              kind: ticket.kind,
              description: ticket.description,
              priceMinor: ticket.priceMinor,
              currency: ticket.currency,
              capacity: ticket.capacity,
              minPerOrder: ticket.minPerOrder,
              maxPerOrder: ticket.maxPerOrder,
              salesStartAt: ticket.salesStartAt,
              salesEndAt: ticket.salesEndAt,
              sortOrder: ticket.sortOrder,
              isActive: ticket.isActive,
            })),
          },
        },
      });
      await tx.eventStatusHistory.create({
        data: { eventId: created.id, fromStatus: null, toStatus: "DRAFT", actorId: principal.id },
      });
      await this.audit.record(
        context,
        {
          action: "event.duplicated",
          targetType: "event",
          targetId: created.id,
          permissionKey: "events.create",
          after: { ...snapshot(created), duplicatedFrom: source.id },
        },
        tx,
      );
      return created.id;
    });
    return this.detail(principal, newId);
  }

  // ─── Publishing workflow ────────────────────────────────────────────────────────────────────────

  async transition(
    principal: Principal,
    context: RequestContext,
    id: string,
    action: EventAction,
    input: { version: number; reason?: string },
  ) {
    const rule = TRANSITIONS[action];
    await this.prisma.client.$transaction(async (tx) => {
      const before = await this.loadScoped(tx, principal, id, rule.permission);
      if (!rule.from.includes(before.status as EventStatus)) throw invalidTransition(before.status, action);
      if (rule.reasonRequired && !input.reason) throw invalidFields({ reason: "Give a reason." });
      if (action === "submit" || action === "publish") {
        const problems = readinessProblems(before, new Date());
        if (problems.length > 0) {
          throw new ApiException(ErrorCode.VALIDATION_FAILED, {
            message: "The event is not ready yet.",
            fields: Object.fromEntries(problems.map((p) => [p.field, p.message])),
            details: problems.map((p) => ({ path: p.field, message: p.message, code: "NOT_READY" })),
          });
        }
        // Publishing re-checks references: a venue or category deactivated since the draft blocks it.
        if (action === "publish") await this.catalogue.assertEventReferences(tx, before);
      }
      const now = new Date();
      await this.bump(tx, principal, id, input.version, {
        status: rule.to,
        ...(rule.to === "PUBLISHED" ? { publishedAt: now } : {}),
        ...(rule.to === "ARCHIVED" ? { archivedAt: now } : {}),
      });
      await tx.eventStatusHistory.create({
        data: {
          eventId: id,
          fromStatus: before.status,
          toStatus: rule.to,
          reason: input.reason ?? null,
          actorId: principal.id,
        },
      });
      await this.audit.record(
        context,
        {
          action: `event.${action}`,
          targetType: "event",
          targetId: id,
          permissionKey: rule.permission,
          before: { status: before.status },
          after: { status: rule.to },
          reason: input.reason ?? null,
        },
        tx,
      );
    });
    return this.detail(principal, id);
  }

  // ─── For the ticket types service (same module) ─────────────────────────────────────────────────

  async loadForTickets(tx: PrismaTx, principal: Principal, id: string) {
    const row = await this.loadScoped(tx, principal, id, "tickets.manage");
    // Ticket changes on a live event are tickets.manage (high risk, audited); no publish right needed.
    this.assertEditable(principal, row, { live: "allowed" });
    return row;
  }
}

import { Body, Controller, Get, HttpCode, Param, Patch, Post, Put, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { z } from "zod";

import {
  Ctx,
  CurrentPrincipal,
  type Principal,
  Public,
  type RequestContext,
  RequirePermission,
} from "../../common/auth/index.js";
import { ApiResult } from "../../common/http/index.js";
import {
  cursorMeta,
  cursorQuerySchema,
  enumListFilter,
  pageMeta,
  pageQuerySchema,
  searchSchema,
} from "../../common/pagination/index.js";
import { slugSchema } from "../../common/text/index.js";
import { PUBLIC_LIMIT } from "../catalogue/index.js";
import { EVENT_STATUSES, type EventAction, VIDEO_URL_PATTERN } from "./event-rules.js";
import { EventsService } from "./events.service.js";
import { PublicEventsService } from "./public-events.service.js";
import { TICKET_KINDS, TicketTypesService } from "./ticket-types.service.js";

const idParam = z.object({ id: z.uuid() });
const ticketParam = z.object({ id: z.uuid(), ticketTypeId: z.uuid() });
/** ISO 8601 with an offset (JSON has no date type), converted to a Date. */
const instant = z.iso.datetime({ offset: true });
const toDate = (value: string) => new Date(value);
const optionalText = (max: number) => z.string().trim().max(max).nullable().optional();
const version = z.number().int().min(1);
const reason = z.string().trim().min(5).max(500);

const eventFields = z.object({
  slug: slugSchema(120).optional(),
  title: z.string().trim().min(3).max(160),
  summary: z.string().trim().min(10).max(300),
  description: z.string().trim().max(20_000).optional(),
  categoryId: z.uuid(),
  cityId: z.uuid(),
  venueId: z.uuid().nullable().optional(),
  timezone: z
    .string()
    .trim()
    .max(64)
    .regex(/^[A-Za-z]+\/[A-Za-z_]+(?:\/[A-Za-z_]+)?$/, "Use an IANA time zone such as Asia/Kolkata")
    .optional(),
  startsAt: instant,
  endsAt: instant,
  capacity: z.number().int().min(1).max(1_000_000).nullable().optional(),
  coverMediaId: z.uuid().nullable().optional(),
  seoTitle: optionalText(70),
  seoDescription: optionalText(160),
  tagIds: z.array(z.uuid()).max(20).optional(),
});
const createSchema = eventFields;
const updateSchema = eventFields.partial().extend({ version });

const listSchema = pageQuerySchema.extend({
  q: searchSchema,
  status: enumListFilter(EVENT_STATUSES),
  cityId: z.uuid().optional(),
  categoryId: z.uuid().optional(),
  startsFrom: instant.optional(),
  startsTo: instant.optional(),
});

const scheduleSchema = z.object({
  version,
  items: z
    .array(
      z.object({
        title: z.string().trim().min(2).max(160),
        description: optionalText(1000),
        startsAt: instant,
        endsAt: instant,
      }),
    )
    .max(50),
});

const gallerySchema = z.object({
  version,
  items: z
    .array(
      z.discriminatedUnion("kind", [
        z.object({ kind: z.literal("IMAGE"), mediaId: z.uuid(), caption: optionalText(300) }),
        z.object({
          kind: z.literal("VIDEO"),
          videoUrl: z.string().trim().max(500).regex(VIDEO_URL_PATTERN, "Use a YouTube or Vimeo https link"),
          caption: optionalText(300),
        }),
      ]),
    )
    .max(30),
});

const transitionSchema = z.object({ version, reason: reason.optional() });

/** A technical bound so prices fit comfortably in every client's number type; not a business limit. */
const MAX_PRICE_MINOR = 999_999_999_999;
const ticketFields = z.object({
  name: z.string().trim().min(2).max(80),
  kind: z.enum(TICKET_KINDS),
  description: optionalText(500),
  priceMinor: z.number().int().min(0).max(MAX_PRICE_MINOR),
  capacity: z.number().int().min(1).max(1_000_000),
  minPerOrder: z.number().int().min(1).max(1_000).optional(),
  maxPerOrder: z.number().int().min(1).max(1_000).optional(),
  salesStartAt: instant.nullable().optional(),
  salesEndAt: instant.nullable().optional(),
  sortOrder: z.number().int().min(0).max(1_000).optional(),
  isActive: z.boolean().optional(),
});
const ticketCreate = ticketFields;
const ticketUpdate = ticketFields.partial();

const optionalDate = (value: string | null | undefined) =>
  value === undefined ? undefined : value === null ? null : new Date(value);

@ApiTags("events")
@ApiBearerAuth("session")
@Controller({ path: "admin/events", version: "1" })
export class EventsController {
  private readonly events: EventsService;
  private readonly tickets: TicketTypesService;

  constructor(events: EventsService, tickets: TicketTypesService) {
    this.events = events;
    this.tickets = tickets;
  }

  @Get()
  @RequirePermission("events.read")
  @ApiOperation({
    summary: "List events in the caller's scope (filters: status, city, category, dates, text)",
  })
  async list(
    @CurrentPrincipal() principal: Principal,
    @Query({ schema: listSchema }) query: z.output<typeof listSchema>,
  ) {
    const { items, total } = await this.events.list(principal, {
      ...query,
      startsFrom: query.startsFrom ? toDate(query.startsFrom) : undefined,
      startsTo: query.startsTo ? toDate(query.startsTo) : undefined,
    });
    return new ApiResult(items, pageMeta(query, total));
  }

  @Post()
  @RequirePermission("events.create")
  @ApiOperation({ summary: "Create an event (as a draft)" })
  create(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Body({ schema: createSchema }) body: z.output<typeof createSchema>,
  ) {
    return this.events.create(principal, context, {
      ...body,
      startsAt: toDate(body.startsAt),
      endsAt: toDate(body.endsAt),
    });
  }

  @Get(":id")
  @RequirePermission("events.read")
  @ApiOperation({ summary: "An event with schedule, gallery, tags, ticket types and its publish checklist" })
  detail(
    @CurrentPrincipal() principal: Principal,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
  ) {
    return this.events.detail(principal, params.id);
  }

  @Get(":id/history")
  @RequirePermission("events.read")
  @ApiOperation({ summary: "Status history and audit entries for an event" })
  history(
    @CurrentPrincipal() principal: Principal,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
  ) {
    return this.events.history(principal, params.id);
  }

  @Patch(":id")
  @RequirePermission("events.update")
  @ApiOperation({
    summary: "Edit details, venue, dates, capacity, cover, tags and SEO (send the version you edited)",
  })
  update(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: updateSchema }) body: z.output<typeof updateSchema>,
  ) {
    return this.events.update(principal, context, params.id, {
      ...body,
      startsAt: body.startsAt ? toDate(body.startsAt) : undefined,
      endsAt: body.endsAt ? toDate(body.endsAt) : undefined,
    });
  }

  @Put(":id/schedule")
  @RequirePermission("events.update")
  @ApiOperation({ summary: "Replace the event's sessions (each within the event's start and end)" })
  schedule(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: scheduleSchema }) body: z.output<typeof scheduleSchema>,
  ) {
    return this.events.replaceSchedule(principal, context, params.id, {
      version: body.version,
      items: body.items.map((item) => ({
        ...item,
        startsAt: toDate(item.startsAt),
        endsAt: toDate(item.endsAt),
      })),
    });
  }

  @Put(":id/gallery")
  @RequirePermission("events.update")
  @ApiOperation({ summary: "Replace the gallery: library images and YouTube/Vimeo links, in order" })
  gallery(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: gallerySchema }) body: z.output<typeof gallerySchema>,
  ) {
    return this.events.replaceGallery(principal, context, params.id, body);
  }

  @Post(":id/duplicate")
  @RequirePermission("events.create")
  @ApiOperation({ summary: "Copy an event into a new draft" })
  duplicate(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
  ) {
    return this.events.duplicate(principal, context, params.id);
  }

  private move(
    action: EventAction,
    principal: Principal,
    context: RequestContext,
    id: string,
    body: z.output<typeof transitionSchema>,
  ) {
    return this.events.transition(principal, context, id, action, body);
  }

  @Post(":id/submit-review")
  @HttpCode(200)
  @RequirePermission("events.update")
  @ApiOperation({ summary: "DRAFT → IN_REVIEW (the event must be complete)" })
  submit(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: transitionSchema }) body: z.output<typeof transitionSchema>,
  ) {
    return this.move("submit", principal, context, params.id, body);
  }

  @Post(":id/withdraw")
  @HttpCode(200)
  @RequirePermission("events.update")
  @ApiOperation({ summary: "IN_REVIEW → DRAFT (the editor takes it back)" })
  withdraw(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: transitionSchema }) body: z.output<typeof transitionSchema>,
  ) {
    return this.move("withdraw", principal, context, params.id, body);
  }

  @Post(":id/reject")
  @HttpCode(200)
  @RequirePermission("events.publish")
  @ApiOperation({ summary: "IN_REVIEW → DRAFT (the reviewer sends it back; reason required)" })
  reject(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: transitionSchema }) body: z.output<typeof transitionSchema>,
  ) {
    return this.move("reject", principal, context, params.id, body);
  }

  @Post(":id/publish")
  @HttpCode(200)
  @RequirePermission("events.publish")
  @ApiOperation({ summary: "IN_REVIEW or UNPUBLISHED → PUBLISHED (the event must be complete)" })
  publish(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: transitionSchema }) body: z.output<typeof transitionSchema>,
  ) {
    return this.move("publish", principal, context, params.id, body);
  }

  @Post(":id/unpublish")
  @HttpCode(200)
  @RequirePermission("events.publish")
  @ApiOperation({ summary: "PUBLISHED → UNPUBLISHED (reason required)" })
  unpublish(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: transitionSchema }) body: z.output<typeof transitionSchema>,
  ) {
    return this.move("unpublish", principal, context, params.id, body);
  }

  @Post(":id/archive")
  @HttpCode(200)
  @RequirePermission("events.archive")
  @ApiOperation({ summary: "DRAFT or UNPUBLISHED → ARCHIVED, permanently (reason required)" })
  archive(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: transitionSchema }) body: z.output<typeof transitionSchema>,
  ) {
    return this.move("archive", principal, context, params.id, body);
  }

  @Post(":id/ticket-types")
  @RequirePermission("tickets.manage")
  @ApiOperation({ summary: "Add a ticket type (price in paise, INR; fees and GST come later)" })
  createTicket(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: ticketCreate }) body: z.output<typeof ticketCreate>,
  ) {
    return this.tickets.create(principal, context, params.id, {
      ...body,
      salesStartAt: optionalDate(body.salesStartAt),
      salesEndAt: optionalDate(body.salesEndAt),
    });
  }

  @Patch(":id/ticket-types/:ticketTypeId")
  @RequirePermission("tickets.manage")
  @ApiOperation({ summary: "Edit, reprice or deactivate a ticket type (audited)" })
  updateTicket(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: ticketParam }) params: z.output<typeof ticketParam>,
    @Body({ schema: ticketUpdate }) body: z.output<typeof ticketUpdate>,
  ) {
    return this.tickets.update(principal, context, params.id, params.ticketTypeId, {
      ...body,
      salesStartAt: optionalDate(body.salesStartAt),
      salesEndAt: optionalDate(body.salesEndAt),
    });
  }
}

const booleanQuery = z.enum(["true", "false"]).transform((value) => value === "true");
const publicListSchema = cursorQuerySchema.extend({
  q: searchSchema,
  category: slugSchema(80).optional(),
  city: slugSchema(80).optional(),
  dateFrom: instant.optional(),
  dateTo: instant.optional(),
  priceMin: z.coerce.number().int().min(0).max(MAX_PRICE_MINOR).optional(),
  priceMax: z.coerce.number().int().min(0).max(MAX_PRICE_MINOR).optional(),
  includePast: booleanQuery.optional(),
});
const slugParam = z.object({ slug: slugSchema(120) });

@ApiTags("public")
@Controller({ path: "public/events", version: "1" })
export class PublicEventsController {
  private readonly events: PublicEventsService;

  constructor(events: PublicEventsService) {
    this.events = events;
  }

  @Get()
  @Public()
  @Throttle(PUBLIC_LIMIT)
  @ApiOperation({ summary: "Published events, soonest first (search, category, city, dates, price; cursor)" })
  async list(@Query({ schema: publicListSchema }) query: z.output<typeof publicListSchema>) {
    const { items, nextCursor } = await this.events.list({
      ...query,
      dateFrom: query.dateFrom ? toDate(query.dateFrom) : undefined,
      dateTo: query.dateTo ? toDate(query.dateTo) : undefined,
    });
    return new ApiResult(items, cursorMeta(query.limit, nextCursor));
  }

  @Get(":slug")
  @Public()
  @Throttle(PUBLIC_LIMIT)
  @ApiOperation({ summary: "A published event with schedule, gallery, ticket types and SEO metadata" })
  detail(@Param({ schema: slugParam }) params: z.output<typeof slugParam>) {
    return this.events.detail(params.slug);
  }
}

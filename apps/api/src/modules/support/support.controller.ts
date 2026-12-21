import { Body, Controller, Get, Headers, HttpCode, Param, Post, Put, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { z } from "zod";

import {
  Ctx,
  CurrentPrincipal,
  type Principal,
  Public,
  type RequestContext,
  RequireAnyPermission,
  RequirePermission,
} from "../../common/auth/index.js";
import { ApiResult } from "../../common/http/index.js";
import { enumListFilter, pageMeta, pageQuerySchema, searchSchema } from "../../common/pagination/index.js";
import { REFERENCE_PATTERN } from "../bookings/index.js";
import {
  SETTABLE_STATUSES,
  STAFF_CHANNELS,
  SUPPORT_CATEGORIES,
  SUPPORT_CHANNELS,
  SUPPORT_NUMBER_PATTERN,
  SUPPORT_PRIORITIES,
  SUPPORT_STATUSES,
} from "./support-rules.js";
import { SupportService } from "./support.service.js";

const MINUTE = 60_000;
/** The public contact form: a few per minute per IP, and SupportService caps requests per contact. */
const CREATE_LIMIT = { default: { limit: 5, ttl: MINUTE } };
const READ_LIMIT = { default: { limit: 60, ttl: MINUTE } };
const MESSAGE_LIMIT = { default: { limit: 10, ttl: MINUTE } };

const upper = (pattern: RegExp) =>
  z
    .string()
    .trim()
    .transform((value) => value.toUpperCase())
    .pipe(z.string().regex(pattern));

const idParam = z.object({ id: z.uuid() });
const numberParam = z.object({ number: upper(SUPPORT_NUMBER_PATTERN) });
const referenceParam = z.object({ reference: upper(REFERENCE_PATTERN) });

const name = z.string().trim().min(2).max(160);
const subject = z
  .string()
  .trim()
  .min(3)
  .max(200)
  .refine((value) => !/[\r\n]/.test(value), "One line only.");
const message = z.string().trim().min(5).max(5000);
const optionalText = (schema: z.ZodType<string, string>) =>
  z
    .string()
    .trim()
    .transform((value) => (value === "" ? undefined : value))
    .pipe(schema.optional())
    .optional();
const version = z.number().int().min(1);

const contactFormSchema = z.object({
  name,
  email: optionalText(z.email().max(320)),
  phone: optionalText(z.string().min(8).max(20)),
  subject,
  category: z.enum(SUPPORT_CATEGORIES),
  message,
  /** Honeypot: people never see this field; bots that fill it are refused. */
  website: z.string().max(0, "Leave this field empty.").optional(),
});
const bookingRequestSchema = z.object({ subject, category: z.enum(SUPPORT_CATEGORIES), message });
const customerMessageSchema = z.object({ message });

const booleanQuery = z.enum(["true", "false"]).transform((value) => value === "true");
const listSchema = pageQuerySchema.extend({
  q: searchSchema,
  status: enumListFilter(SUPPORT_STATUSES),
  priority: enumListFilter(SUPPORT_PRIORITIES),
  category: enumListFilter(SUPPORT_CATEGORIES),
  channel: enumListFilter(SUPPORT_CHANNELS),
  assignee: z.union([z.literal("me"), z.literal("unassigned"), z.uuid()]).optional(),
  escalated: booleanQuery.optional(),
});
const createSchema = z.object({
  channel: z.enum(STAFF_CHANNELS),
  name,
  email: optionalText(z.email().max(320)),
  phone: optionalText(z.string().min(8).max(20)),
  subject,
  category: z.enum(SUPPORT_CATEGORIES),
  priority: z.enum(SUPPORT_PRIORITIES).default("NORMAL"),
  message,
  orderReference: optionalText(z.string().regex(REFERENCE_PATTERN)),
  assigneeId: z.uuid().optional(),
});
const replySchema = z.object({ body: message, version });
const noteSchema = z.object({ body: message });
const assignSchema = z.object({ assigneeId: z.uuid().nullable(), version });
const statusSchema = z.object({ status: z.enum(SETTABLE_STATUSES), version });
const prioritySchema = z.object({
  priority: z.enum(SUPPORT_PRIORITIES),
  version,
  reason: optionalText(z.string().max(500)),
});
const escalateSchema = z.object({ toStaffId: z.uuid(), reason: z.string().trim().min(5).max(500), version });
const resolveSchema = z.object({ resolution: z.string().trim().min(5).max(2000), version });
const closeSchema = z.object({ version });
const reopenSchema = z.object({ reason: z.string().trim().min(5).max(500), version });

/**
 * Customers' side of support (D27): the website's contact form, a request from a booking (with the
 * booking's access token), and the ticket's own page (with the ticket token returned at creation).
 */
@ApiTags("support")
@Controller({ path: "public/support", version: "1" })
export class PublicSupportController {
  private readonly support: SupportService;

  constructor(support: SupportService) {
    this.support = support;
  }

  @Post("tickets")
  @Public()
  @Throttle(CREATE_LIMIT)
  @ApiOperation({ summary: "Contact form: raise a support request; returns the ticket and its access token" })
  create(
    @Ctx() context: RequestContext,
    @Body({ schema: contactFormSchema }) body: z.output<typeof contactFormSchema>,
  ) {
    return this.support.createFromForm(context, body);
  }

  @Post("bookings/:reference/tickets")
  @Public()
  @Throttle(CREATE_LIMIT)
  @ApiHeader({ name: "X-Booking-Token", required: true })
  @ApiOperation({ summary: "Raise a support request about a booking (the buyer's details come from it)" })
  createForBooking(
    @Ctx() context: RequestContext,
    @Param({ schema: referenceParam }) params: z.output<typeof referenceParam>,
    @Headers("x-booking-token") token: string | undefined,
    @Body({ schema: bookingRequestSchema }) body: z.output<typeof bookingRequestSchema>,
  ) {
    return this.support.createFromBooking(context, params.reference, token, body);
  }

  @Get("tickets/:number")
  @Public()
  @Throttle(READ_LIMIT)
  @ApiHeader({ name: "X-Support-Token", required: true })
  @ApiOperation({ summary: "The customer's request: status and conversation (no internal notes)" })
  detail(
    @Param({ schema: numberParam }) params: z.output<typeof numberParam>,
    @Headers("x-support-token") token: string | undefined,
  ) {
    return this.support.publicDetail(params.number, token);
  }

  @Post("tickets/:number/messages")
  @Public()
  @Throttle(MESSAGE_LIMIT)
  @ApiHeader({ name: "X-Support-Token", required: true })
  @ApiOperation({ summary: "The customer writes again (reopens a resolved request; a closed one is final)" })
  addMessage(
    @Ctx() context: RequestContext,
    @Param({ schema: numberParam }) params: z.output<typeof numberParam>,
    @Headers("x-support-token") token: string | undefined,
    @Body({ schema: customerMessageSchema }) body: z.output<typeof customerMessageSchema>,
  ) {
    return this.support.publicMessage(context, params.number, token, body.message);
  }
}

/** The support inbox for staff (D27). Every route checks its permission and the ticket's scope. */
@ApiTags("support")
@ApiBearerAuth("session")
@Controller({ path: "admin/support", version: "1" })
export class SupportController {
  private readonly support: SupportService;

  constructor(support: SupportService) {
    this.support = support;
  }

  @Get("tickets")
  @RequirePermission("support.tickets.read")
  @ApiOperation({
    summary: "Support tickets in scope (search number, booking reference, subject or customer)",
  })
  async list(
    @CurrentPrincipal() principal: Principal,
    @Query({ schema: listSchema }) query: z.output<typeof listSchema>,
  ) {
    const { items, total } = await this.support.list(principal, query);
    return new ApiResult(items, pageMeta(query, total));
  }

  @Get("summary")
  @RequirePermission("support.tickets.read")
  @ApiOperation({ summary: "Open, unassigned, mine, escalated and urgent counts (in scope)" })
  summary(@CurrentPrincipal() principal: Principal) {
    return this.support.summary(principal);
  }

  @Get("assignees")
  @RequireAnyPermission("support.tickets.manage", "support.tickets.escalate", "support.tickets.create")
  @ApiOperation({ summary: "Active staff to assign or escalate support tickets to" })
  assignees() {
    return this.support.assignees();
  }

  @Post("tickets")
  @RequirePermission("support.tickets.create")
  @ApiOperation({ summary: "Record a request taken by phone, e-mail or in person" })
  create(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Body({ schema: createSchema }) body: z.output<typeof createSchema>,
  ) {
    return this.support.create(principal, context, body);
  }

  @Get("tickets/:id")
  @RequirePermission("support.tickets.read")
  @ApiOperation({ summary: "A ticket: conversation, internal notes, history and e-mails sent about it" })
  detail(
    @CurrentPrincipal() principal: Principal,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
  ) {
    return this.support.detail(principal, params.id);
  }

  @Post("tickets/:id/replies")
  @HttpCode(200)
  @RequirePermission("support.tickets.reply")
  @ApiOperation({
    summary: "Reply to the customer (e-mailed to them); the ticket then waits on the customer",
  })
  reply(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: replySchema }) body: z.output<typeof replySchema>,
  ) {
    return this.support.reply(principal, context, params.id, body);
  }

  @Post("tickets/:id/notes")
  @HttpCode(200)
  @RequirePermission("support.tickets.reply")
  @ApiOperation({ summary: "Add an internal note (staff only; never shown or sent to the customer)" })
  note(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: noteSchema }) body: z.output<typeof noteSchema>,
  ) {
    return this.support.note(principal, context, params.id, body);
  }

  @Put("tickets/:id/assignee")
  @RequirePermission("support.tickets.manage")
  @ApiOperation({ summary: "Assign or unassign the ticket" })
  assign(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: assignSchema }) body: z.output<typeof assignSchema>,
  ) {
    return this.support.assign(principal, context, params.id, body);
  }

  @Put("tickets/:id/status")
  @RequirePermission("support.tickets.manage")
  @ApiOperation({ summary: "Mark the ticket open or waiting on the customer" })
  setStatus(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: statusSchema }) body: z.output<typeof statusSchema>,
  ) {
    return this.support.setStatus(principal, context, params.id, body);
  }

  @Put("tickets/:id/priority")
  @RequirePermission("support.tickets.manage")
  @ApiOperation({ summary: "Change the priority" })
  setPriority(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: prioritySchema }) body: z.output<typeof prioritySchema>,
  ) {
    return this.support.setPriority(principal, context, params.id, body);
  }

  @Post("tickets/:id/escalate")
  @HttpCode(200)
  @RequirePermission("support.tickets.escalate")
  @ApiOperation({ summary: "Escalate to a supervisor: one level up, assigned to them, and e-mailed" })
  escalate(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: escalateSchema }) body: z.output<typeof escalateSchema>,
  ) {
    return this.support.escalate(principal, context, params.id, body);
  }

  @Post("tickets/:id/resolve")
  @HttpCode(200)
  @RequirePermission("support.tickets.manage")
  @ApiOperation({ summary: "Resolve the ticket with what was done (the customer is e-mailed)" })
  resolve(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: resolveSchema }) body: z.output<typeof resolveSchema>,
  ) {
    return this.support.resolve(principal, context, params.id, body);
  }

  @Post("tickets/:id/close")
  @HttpCode(200)
  @RequirePermission("support.tickets.manage")
  @ApiOperation({ summary: "Close a resolved ticket (the customer can no longer write to it)" })
  close(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: closeSchema }) body: z.output<typeof closeSchema>,
  ) {
    return this.support.close(principal, context, params.id, body);
  }

  @Post("tickets/:id/reopen")
  @HttpCode(200)
  @RequirePermission("support.tickets.manage")
  @ApiOperation({ summary: "Reopen a resolved or closed ticket" })
  reopen(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: reopenSchema }) body: z.output<typeof reopenSchema>,
  ) {
    return this.support.reopen(principal, context, params.id, body);
  }
}

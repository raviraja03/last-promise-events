import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { z } from "zod";

import {
  Ctx,
  CurrentPrincipal,
  type Principal,
  type RequestContext,
  RequirePermission,
} from "../../common/auth/index.js";
import { ApiResult } from "../../common/http/index.js";
import { enumListFilter, pageMeta, pageQuerySchema, searchSchema } from "../../common/pagination/index.js";
import { CUSTOMER_KINDS, LEAD_SOURCES } from "../crm/index.js";
import { EnquiriesService } from "./enquiries.service.js";
import {
  BUDGET_BANDS,
  CONTACT_METHODS,
  ENQUIRY_PRIORITIES,
  ENQUIRY_STATUSES,
  SERVICE_CATEGORIES,
  VENUE_STATUSES,
} from "./enquiry-rules.js";

const idParam = z.object({ id: z.uuid() });
const instant = z.iso.datetime({ offset: true });
const day = z.iso.date();
const toDay = (value: string | null | undefined) =>
  value === undefined || value === null ? null : new Date(`${value}T00:00:00.000Z`);
const optionalText = (max: number) => z.string().trim().max(max).nullable().optional();
const version = z.number().int().min(1);
const reason = z.string().trim().min(5).max(500);
const STAFF_SOURCES = LEAD_SOURCES.filter((source) => source !== "WEBSITE") as [
  Exclude<(typeof LEAD_SOURCES)[number], "WEBSITE">,
  ...Exclude<(typeof LEAD_SOURCES)[number], "WEBSITE">[],
];

const listSchema = pageQuerySchema.extend({
  q: searchSchema,
  status: enumListFilter(ENQUIRY_STATUSES),
  priority: enumListFilter(ENQUIRY_PRIORITIES),
  source: z.enum(LEAD_SOURCES).optional(),
  assignee: z.union([z.literal("me"), z.literal("unassigned"), z.uuid()]).optional(),
  serviceCategory: z.enum(SERVICE_CATEGORIES).optional(),
  createdFrom: instant.optional(),
  createdTo: instant.optional(),
});

/** The website form's rules (src/lib/enquiries and the event_enquiries CHECKs), for staff-taken enquiries. */
const createSchema = z.object({
  customerName: z.string().trim().min(2).max(160),
  customerEmail: z.email().max(320),
  customerPhone: z.string().trim().min(8).max(20),
  preferredContactMethod: z.enum(CONTACT_METHODS),
  companyName: optionalText(180),
  serviceCategory: z.enum(SERVICE_CATEGORIES),
  eventType: z.string().trim().min(2).max(120),
  eventDate: day.nullable().optional(),
  dateFlexible: z.boolean().optional(),
  eventCity: z.string().trim().min(2).max(120),
  eventLocation: optionalText(180),
  expectedGuests: z.number().int().min(1).max(100_000).nullable().optional(),
  estimatedBudget: z.enum(BUDGET_BANDS).nullable().optional(),
  venueStatus: z.enum(VENUE_STATUSES),
  eventDescription: optionalText(5000),
  consentToContact: z.literal(true, { error: "Confirm the customer agreed to be contacted." }),
  source: z.enum(STAFF_SOURCES),
  sourceDetail: optionalText(200),
  priority: z.enum(ENQUIRY_PRIORITIES).optional(),
  assigneeId: z.uuid().nullable().optional(),
});
const triageSchema = z.object({
  priority: z.enum(ENQUIRY_PRIORITIES).optional(),
  source: z.enum(LEAD_SOURCES).optional(),
  sourceDetail: optionalText(200),
  version,
});
const assignSchema = z.object({ assigneeId: z.uuid().nullable(), version });
const statusSchema = z.object({
  status: z.enum(ENQUIRY_STATUSES),
  fromStatus: z.enum(ENQUIRY_STATUSES),
  reason: reason.optional(),
});
const convertSchema = z.object({
  title: z.string().trim().min(3).max(160).optional(),
  customerId: z.uuid().optional(),
  customer: z
    .object({
      kind: z.enum(CUSTOMER_KINDS).optional(),
      fullName: z.string().trim().min(2).max(160),
      companyName: optionalText(180),
      email: z.email().max(320).nullable().optional(),
      phone: z.string().trim().min(8).max(20).nullable().optional(),
      city: optionalText(120),
    })
    .optional(),
  allowDuplicate: z.boolean().optional(),
  assigneeId: z.uuid().nullable().optional(),
  version,
});

@ApiTags("enquiries")
@ApiBearerAuth("session")
@Controller({ path: "admin/enquiries", version: "1" })
export class EnquiriesController {
  private readonly enquiries: EnquiriesService;

  constructor(enquiries: EnquiriesService) {
    this.enquiries = enquiries;
  }

  @Get()
  @RequirePermission("enquiries.read")
  @ApiOperation({ summary: "Enquiries in the caller's scope (website and staff-taken), newest first" })
  async list(
    @CurrentPrincipal() principal: Principal,
    @Query({ schema: listSchema }) query: z.output<typeof listSchema>,
  ) {
    const { items, total } = await this.enquiries.list(principal, {
      ...query,
      createdFrom: query.createdFrom ? new Date(query.createdFrom) : undefined,
      createdTo: query.createdTo ? new Date(query.createdTo) : undefined,
    });
    return new ApiResult(items, pageMeta(query, total));
  }

  @Get("dashboard")
  @RequirePermission("enquiries.read")
  @ApiOperation({ summary: "Enquiry counts by status and source, unassigned, new this week, follow-ups" })
  dashboard(@CurrentPrincipal() principal: Principal) {
    return this.enquiries.dashboard(principal);
  }

  @Post()
  @RequirePermission("enquiries.manage")
  @ApiOperation({ summary: "Record an enquiry taken by phone, e-mail, WhatsApp, in person or by referral" })
  create(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Body({ schema: createSchema }) body: z.output<typeof createSchema>,
  ) {
    return this.enquiries.create(principal, context, { ...body, eventDate: toDay(body.eventDate) });
  }

  @Get(":id")
  @RequirePermission("enquiries.read")
  @ApiOperation({ summary: "An enquiry with its triage data and the status moves allowed now" })
  detail(
    @CurrentPrincipal() principal: Principal,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
  ) {
    return this.enquiries.detail(principal, params.id);
  }

  @Get(":id/activity")
  @RequirePermission("enquiries.read")
  @ApiOperation({ summary: "Audit history plus the website's legacy status trail" })
  activity(
    @CurrentPrincipal() principal: Principal,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
  ) {
    return this.enquiries.activity(principal, params.id);
  }

  @Patch(":id")
  @RequirePermission("enquiries.manage")
  @ApiOperation({ summary: "Change priority, source and source detail (send the version you edited)" })
  triage(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: triageSchema }) body: z.output<typeof triageSchema>,
  ) {
    return this.enquiries.triage(principal, context, params.id, body);
  }

  @Post(":id/assign")
  @HttpCode(200)
  @RequirePermission("enquiries.assign")
  @ApiOperation({ summary: "Assign the enquiry to an active staff member, or unassign it" })
  assign(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: assignSchema }) body: z.output<typeof assignSchema>,
  ) {
    return this.enquiries.assign(principal, context, params.id, body);
  }

  @Post(":id/status")
  @HttpCode(200)
  @RequirePermission("enquiries.manage")
  @ApiOperation({ summary: "Move the enquiry's status (send the status you saw; LOST needs a reason)" })
  status(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: statusSchema }) body: z.output<typeof statusSchema>,
  ) {
    return this.enquiries.setStatus(principal, context, params.id, body);
  }

  @Post(":id/convert")
  @HttpCode(200)
  @RequirePermission("enquiries.manage", "leads.create")
  @ApiOperation({ summary: "Convert the enquiry into a lead, linked to a new or existing customer profile" })
  convert(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: convertSchema }) body: z.output<typeof convertSchema>,
  ) {
    return this.enquiries.convert(principal, context, params.id, body);
  }
}

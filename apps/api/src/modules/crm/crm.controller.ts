import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
  StreamableFile,
} from "@nestjs/common";
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import type { Request, Response } from "express";
import { z } from "zod";

import {
  Ctx,
  CurrentPrincipal,
  type Principal,
  type RequestContext,
  RequireAnyPermission,
  RequirePermission,
} from "../../common/auth/index.js";
import { ApiResult } from "../../common/http/index.js";
import { enumListFilter, pageMeta, pageQuerySchema, searchSchema } from "../../common/pagination/index.js";
import { StaffAccountsService } from "../users/index.js";
import {
  ATTACHMENT_SUBJECTS,
  CUSTOMER_KINDS,
  FOLLOW_UP_STATUSES,
  FOLLOW_UP_SUBJECTS,
  INTERACTION_DIRECTIONS,
  INTERACTION_KINDS,
  LEAD_SOURCES,
  LEAD_STAGES,
  NOTE_SUBJECTS,
  PROPOSAL_STATUSES,
  REQUIREMENT_CATEGORIES,
  REQUIREMENT_STATUSES,
} from "./crm-rules.js";
import { CrmRecordsService } from "./crm-records.service.js";
import { CustomersService } from "./customers.service.js";
import { LeadsService } from "./leads.service.js";
import { ProposalsService } from "./proposals.service.js";

// ─── Shared schemas ─────────────────────────────────────────────────────────────────────────────────

const idParam = z.object({ id: z.uuid() });
const requirementParam = z.object({ id: z.uuid(), requirementId: z.uuid() });
const instant = z.iso.datetime({ offset: true });
const day = z.iso.date();
const toDate = (value: string) => new Date(value);
const toDay = (value: string | null | undefined) =>
  value === undefined ? undefined : value === null ? null : new Date(`${value}T00:00:00.000Z`);
const optionalText = (max: number) => z.string().trim().max(max).nullable().optional();
const version = z.number().int().min(1);
const reason = z.string().trim().min(5).max(500);
/** A technical bound so amounts fit every client's number type; not a business limit. */
const MAX_AMOUNT_MINOR = 999_999_999_999;
const amountMinor = z.number().int().min(0).max(MAX_AMOUNT_MINOR);
const email = z.email().max(320);
const phone = z.string().trim().min(8).max(20);

/** Read access to any record a note, follow-up or attachment can belong to. */
const SUBJECT_READ = ["enquiries.read", "leads.read", "customers.read", "operations.read"] as const;
const SUBJECT_WRITE = ["enquiries.manage", "leads.update", "customers.manage", "operations.manage"] as const;

// ─── Customers ──────────────────────────────────────────────────────────────────────────────────────

const customerFields = z.object({
  kind: z.enum(CUSTOMER_KINDS).optional(),
  fullName: z.string().trim().min(2).max(160),
  companyName: optionalText(180),
  email: email.nullable().optional(),
  phone: phone.nullable().optional(),
  city: optionalText(120),
});
const customerCreate = customerFields.extend({ allowDuplicate: z.boolean().optional() });
const customerUpdate = customerFields.partial().extend({ version, allowDuplicate: z.boolean().optional() });
const customerList = pageQuerySchema.extend({
  q: searchSchema,
  status: enumListFilter(["ACTIVE", "MERGED"]),
});
const duplicateQuery = z
  .object({ email: email.optional(), phone: phone.optional(), excludeId: z.uuid().optional() })
  .refine((value) => value.email || value.phone, { message: "Give an e-mail or a phone", path: ["email"] });
const interactionSchema = z.object({
  kind: z.enum(INTERACTION_KINDS),
  direction: z.enum(INTERACTION_DIRECTIONS),
  summary: z.string().trim().min(3).max(2000),
  occurredAt: instant,
  leadId: z.uuid().nullable().optional(),
});
const mergeSchema = z.object({ duplicateId: z.uuid(), version, reason });

@ApiTags("crm")
@ApiBearerAuth("session")
@Controller({ path: "admin/customers", version: "1" })
export class CustomersController {
  private readonly customers: CustomersService;

  constructor(customers: CustomersService) {
    this.customers = customers;
  }

  @Get()
  @RequirePermission("customers.read")
  @ApiOperation({
    summary: "Customer profiles in the caller's scope (search name, company, e-mail, phone, city)",
  })
  async list(
    @CurrentPrincipal() principal: Principal,
    @Query({ schema: customerList }) query: z.output<typeof customerList>,
  ) {
    const { items, total } = await this.customers.list(principal, query);
    return new ApiResult(items, pageMeta(query, total));
  }

  @Get("duplicates")
  @RequirePermission("customers.read")
  @ApiOperation({ summary: "Active profiles sharing an e-mail or phone (others are counted, not shown)" })
  duplicates(
    @CurrentPrincipal() principal: Principal,
    @Query({ schema: duplicateQuery }) query: z.output<typeof duplicateQuery>,
  ) {
    return this.customers.duplicates(principal, query);
  }

  @Post()
  @RequirePermission("customers.manage")
  @ApiOperation({ summary: "Create a customer profile (409 POSSIBLE_DUPLICATE unless allowDuplicate)" })
  create(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Body({ schema: customerCreate }) body: z.output<typeof customerCreate>,
  ) {
    return this.customers.create(principal, context, body);
  }

  @Get(":id")
  @RequirePermission("customers.read")
  @ApiOperation({ summary: "A customer with the leads the caller can see and the interaction history" })
  detail(
    @CurrentPrincipal() principal: Principal,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
  ) {
    return this.customers.detail(principal, params.id);
  }

  @Patch(":id")
  @RequirePermission("customers.manage")
  @ApiOperation({ summary: "Edit a customer profile (send the version you edited)" })
  update(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: customerUpdate }) body: z.output<typeof customerUpdate>,
  ) {
    return this.customers.update(principal, context, params.id, body);
  }

  @Post(":id/interactions")
  @RequirePermission("customers.manage")
  @ApiOperation({ summary: "Log a call, e-mail, meeting, message or site visit" })
  interaction(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: interactionSchema }) body: z.output<typeof interactionSchema>,
  ) {
    return this.customers.addInteraction(principal, context, params.id, {
      ...body,
      occurredAt: toDate(body.occurredAt),
    });
  }

  @Post(":id/merge")
  @HttpCode(200)
  @RequirePermission("customers.manage")
  @ApiOperation({
    summary: "Merge a duplicate profile into this one (moves its leads, interactions and notes)",
  })
  merge(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: mergeSchema }) body: z.output<typeof mergeSchema>,
  ) {
    return this.customers.merge(principal, context, params.id, body);
  }

  @Get(":id/activity")
  @RequirePermission("customers.read")
  @ApiOperation({ summary: "Audit history of a customer profile" })
  activity(
    @CurrentPrincipal() principal: Principal,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
  ) {
    return this.customers.activity(principal, params.id);
  }
}

// ─── Leads ──────────────────────────────────────────────────────────────────────────────────────────

const leadFields = z.object({
  title: z.string().trim().min(3).max(160),
  source: z.enum(LEAD_SOURCES).optional(),
  sourceDetail: optionalText(200),
  eventType: optionalText(120),
  eventDate: day.nullable().optional(),
  city: optionalText(120),
  guestCount: z.number().int().min(1).max(100_000).nullable().optional(),
  budgetMinor: amountMinor.nullable().optional(),
  expectedCloseOn: day.nullable().optional(),
});
const leadCreate = leadFields.extend({
  customerId: z.uuid().optional(),
  customer: customerFields.optional(),
  allowDuplicate: z.boolean().optional(),
  assigneeId: z.uuid().nullable().optional(),
});
const leadUpdate = leadFields.partial().extend({ version });
const assignee = z.union([z.literal("me"), z.literal("unassigned"), z.uuid()]).optional();
const leadList = pageQuerySchema.extend({
  q: searchSchema,
  stage: enumListFilter(LEAD_STAGES),
  source: z.enum(LEAD_SOURCES).optional(),
  assignee,
  customerId: z.uuid().optional(),
});
const boardQuery = z.object({ q: searchSchema, assignee });
const assignSchema = z.object({ assigneeId: z.uuid().nullable(), version, reason: reason.optional() });
const stageSchema = z.object({ stage: z.enum(LEAD_STAGES), reason: reason.optional(), version });
const requirementFields = z.object({
  category: z.enum(REQUIREMENT_CATEGORIES),
  description: z.string().trim().min(2).max(1000),
  quantity: z.number().int().min(1).max(1_000_000).nullable().optional(),
  status: z.enum(REQUIREMENT_STATUSES).optional(),
});
const requirementUpdate = requirementFields.partial();

const proposalFields = z.object({
  title: z.string().trim().min(3).max(160),
  validUntil: day.nullable().optional(),
  introduction: optionalText(5000),
  terms: optionalText(5000),
});
const proposalUpdate = proposalFields.partial().extend({ version });

function leadDates<T extends { eventDate?: string | null; expectedCloseOn?: string | null }>(body: T) {
  return { ...body, eventDate: toDay(body.eventDate), expectedCloseOn: toDay(body.expectedCloseOn) };
}

@ApiTags("crm")
@ApiBearerAuth("session")
@Controller({ path: "admin/leads", version: "1" })
export class LeadsController {
  private readonly leads: LeadsService;
  private readonly proposals: ProposalsService;

  constructor(leads: LeadsService, proposals: ProposalsService) {
    this.leads = leads;
    this.proposals = proposals;
  }

  @Get()
  @RequirePermission("leads.read")
  @ApiOperation({ summary: "Leads in the caller's scope (filters: stage, source, assignee, customer, text)" })
  async list(
    @CurrentPrincipal() principal: Principal,
    @Query({ schema: leadList }) query: z.output<typeof leadList>,
  ) {
    const { items, total } = await this.leads.list(principal, query);
    return new ApiResult(items, pageMeta(query, total));
  }

  @Get("board")
  @RequirePermission("leads.read")
  @ApiOperation({ summary: "The pipeline board: a column per stage (closed leads from the last 30 days)" })
  board(
    @CurrentPrincipal() principal: Principal,
    @Query({ schema: boardQuery }) query: z.output<typeof boardQuery>,
  ) {
    return this.leads.board(principal, query);
  }

  @Post()
  @RequirePermission("leads.create")
  @ApiOperation({
    summary: "Create a lead for an existing customer or a new one (assigned to you by default)",
  })
  create(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Body({ schema: leadCreate }) body: z.output<typeof leadCreate>,
  ) {
    return this.leads.create(principal, context, leadDates(body));
  }

  @Get(":id")
  @RequirePermission("leads.read")
  @ApiOperation({ summary: "A lead with its customer, requirements, stage history and proposals" })
  detail(
    @CurrentPrincipal() principal: Principal,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
  ) {
    return this.leads.detail(principal, params.id);
  }

  @Patch(":id")
  @RequirePermission("leads.update")
  @ApiOperation({ summary: "Edit a lead's details (send the version you edited)" })
  update(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: leadUpdate }) body: z.output<typeof leadUpdate>,
  ) {
    return this.leads.update(principal, context, params.id, leadDates(body));
  }

  @Post(":id/assign")
  @HttpCode(200)
  @RequirePermission("leads.assign")
  @ApiOperation({ summary: "Assign the lead to an active staff member, or unassign it" })
  assign(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: assignSchema }) body: z.output<typeof assignSchema>,
  ) {
    return this.leads.assign(principal, context, params.id, body);
  }

  @Post(":id/stage")
  @HttpCode(200)
  @RequirePermission("leads.update")
  @ApiOperation({
    summary: "Move the lead to a pipeline stage (LOST and reopening need a reason; WON is final)",
  })
  stage(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: stageSchema }) body: z.output<typeof stageSchema>,
  ) {
    return this.leads.moveStage(principal, context, params.id, body);
  }

  @Post(":id/requirements")
  @RequirePermission("leads.update")
  @ApiOperation({ summary: "Record an event requirement for the lead" })
  addRequirement(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: requirementFields }) body: z.output<typeof requirementFields>,
  ) {
    return this.leads.addRequirement(principal, context, params.id, body);
  }

  @Patch(":id/requirements/:requirementId")
  @RequirePermission("leads.update")
  @ApiOperation({ summary: "Edit a requirement" })
  updateRequirement(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: requirementParam }) params: z.output<typeof requirementParam>,
    @Body({ schema: requirementUpdate }) body: z.output<typeof requirementUpdate>,
  ) {
    return this.leads.updateRequirement(principal, context, params.id, params.requirementId, body);
  }

  @Delete(":id/requirements/:requirementId")
  @RequirePermission("leads.update")
  @ApiOperation({ summary: "Remove a requirement" })
  removeRequirement(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: requirementParam }) params: z.output<typeof requirementParam>,
  ) {
    return this.leads.removeRequirement(principal, context, params.id, params.requirementId);
  }

  @Get(":id/activity")
  @RequirePermission("leads.read")
  @ApiOperation({ summary: "Audit history of a lead (including its proposals, notes, files and follow-ups)" })
  activity(
    @CurrentPrincipal() principal: Principal,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
  ) {
    return this.leads.activity(principal, params.id);
  }

  @Post(":id/proposals")
  @RequirePermission("proposals.manage")
  @ApiOperation({ summary: "Draft a proposal for the lead (numbered per lead)" })
  createProposal(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: proposalFields }) body: z.output<typeof proposalFields>,
  ) {
    return this.proposals.create(principal, context, params.id, {
      ...body,
      validUntil: toDay(body.validUntil),
    });
  }
}

// ─── Proposals ──────────────────────────────────────────────────────────────────────────────────────

const proposalList = pageQuerySchema.extend({
  q: searchSchema,
  status: enumListFilter(PROPOSAL_STATUSES),
  leadId: z.uuid().optional(),
});
const itemsSchema = z.object({
  version,
  items: z
    .array(
      z.object({
        description: z.string().trim().min(2).max(300),
        quantity: z.number().int().min(1).max(100_000),
        unitPriceMinor: amountMinor,
        /** Basis points, entered by staff per line (1800 = 18%). */
        taxRateBp: z.number().int().min(0).max(10_000),
      }),
    )
    .max(100),
});
const versionOnly = z.object({ version });
const decisionSchema = z.object({
  outcome: z.enum(["ACCEPTED", "REJECTED"]),
  note: optionalText(1000),
  version,
});
const withdrawSchema = z.object({ reason, version });

@ApiTags("crm")
@ApiBearerAuth("session")
@Controller({ path: "admin/proposals", version: "1" })
export class ProposalsController {
  private readonly proposals: ProposalsService;

  constructor(proposals: ProposalsService) {
    this.proposals = proposals;
  }

  @Get()
  @RequirePermission("proposals.read")
  @ApiOperation({ summary: "Proposals for leads in the caller's scope" })
  async list(
    @CurrentPrincipal() principal: Principal,
    @Query({ schema: proposalList }) query: z.output<typeof proposalList>,
  ) {
    const { items, total } = await this.proposals.list(principal, query);
    return new ApiResult(items, pageMeta(query, total));
  }

  @Get(":id")
  @RequirePermission("proposals.read")
  @ApiOperation({ summary: "A proposal with items, totals and sent revisions" })
  detail(
    @CurrentPrincipal() principal: Principal,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
  ) {
    return this.proposals.detail(principal, params.id);
  }

  @Patch(":id")
  @RequirePermission("proposals.manage")
  @ApiOperation({ summary: "Edit a draft's title, validity, introduction and terms" })
  update(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: proposalUpdate }) body: z.output<typeof proposalUpdate>,
  ) {
    return this.proposals.update(principal, context, params.id, {
      ...body,
      validUntil: toDay(body.validUntil),
    });
  }

  @Put(":id/items")
  @RequirePermission("proposals.manage")
  @ApiOperation({ summary: "Replace a draft's line items (totals are computed by the server)" })
  items(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: itemsSchema }) body: z.output<typeof itemsSchema>,
  ) {
    return this.proposals.replaceItems(principal, context, params.id, body);
  }

  @Post(":id/send")
  @HttpCode(200)
  @RequirePermission("proposals.send")
  @ApiOperation({ summary: "Mark the draft sent (freezes a revision; no e-mail is sent by the system)" })
  send(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: versionOnly }) body: z.output<typeof versionOnly>,
  ) {
    return this.proposals.send(principal, context, params.id, body);
  }

  @Post(":id/decision")
  @HttpCode(200)
  @RequirePermission("proposals.send")
  @ApiOperation({ summary: "Record the customer's acceptance or rejection of a sent proposal" })
  decide(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: decisionSchema }) body: z.output<typeof decisionSchema>,
  ) {
    return this.proposals.decide(principal, context, params.id, body);
  }

  @Post(":id/revise")
  @HttpCode(200)
  @RequirePermission("proposals.manage")
  @ApiOperation({ summary: "Start a new draft revision of a sent or rejected proposal" })
  revise(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: versionOnly }) body: z.output<typeof versionOnly>,
  ) {
    return this.proposals.revise(principal, context, params.id, body);
  }

  @Post(":id/withdraw")
  @HttpCode(200)
  @RequirePermission("proposals.manage")
  @ApiOperation({ summary: "Withdraw a draft or sent proposal" })
  withdraw(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: withdrawSchema }) body: z.output<typeof withdrawSchema>,
  ) {
    return this.proposals.withdraw(principal, context, params.id, body);
  }
}

// ─── Notes, follow-ups, attachments, assignees ──────────────────────────────────────────────────────

const noteSubject = z.object({ subjectType: z.enum(NOTE_SUBJECTS), subjectId: z.uuid() });
const noteCreate = noteSubject.extend({ body: z.string().trim().min(1).max(5000) });
const followUpSubject = z.object({ subjectType: z.enum(FOLLOW_UP_SUBJECTS), subjectId: z.uuid() });
const followUpCreate = followUpSubject.extend({
  title: z.string().trim().min(3).max(160),
  notes: optionalText(1000),
  dueAt: instant,
  assigneeId: z.uuid().optional(),
});
const followUpUpdate = z.object({
  title: z.string().trim().min(3).max(160).optional(),
  notes: optionalText(1000),
  dueAt: instant.optional(),
  assigneeId: z.uuid().optional(),
  version,
});
const calendarQuery = z.object({
  from: instant.optional(),
  to: instant.optional(),
  status: enumListFilter(FOLLOW_UP_STATUSES),
  assignee: z.union([z.literal("me"), z.uuid()]).optional(),
  overdue: z
    .enum(["true", "false"])
    .transform((value) => value === "true")
    .optional(),
});
const completeSchema = z.object({ outcome: z.string().trim().min(2).max(1000), version });
const cancelSchema = z.object({ reason, version });
const attachmentSubject = z.object({ subjectType: z.enum(ATTACHMENT_SUBJECTS), subjectId: z.uuid() });
const uploadQuery = attachmentSubject.extend({ fileName: z.string().trim().max(200).optional() });

/** Accepted request types for the raw attachment body; the bytes are sniffed regardless. */
export const CRM_ATTACHMENT_CONTENT_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/octet-stream",
];
export const CRM_ATTACHMENT_UPLOAD_PATH = "/api/v1/admin/crm/attachments";

/** A file name safe for a Content-Disposition header (ASCII fallback plus the RFC 5987 form). */
function disposition(name: string): string {
  const ascii = name.replace(/[^\x20-\x7e]+/g, "_").replace(/["\\]/g, "_");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

@ApiTags("crm")
@ApiBearerAuth("session")
@Controller({ path: "admin/crm", version: "1" })
export class CrmRecordsController {
  private readonly records: CrmRecordsService;
  private readonly staff: StaffAccountsService;

  constructor(records: CrmRecordsService, staff: StaffAccountsService) {
    this.records = records;
    this.staff = staff;
  }

  @Get("assignees")
  @RequireAnyPermission("enquiries.assign", "leads.assign", "crm.tasks.manage", "operations.manage")
  @ApiOperation({ summary: "Active staff to assign enquiries, leads, follow-ups and project work to" })
  assignees() {
    return this.staff.activeDirectory();
  }

  @Get("notes")
  @RequireAnyPermission(...SUBJECT_READ)
  @ApiOperation({ summary: "Internal notes on an enquiry, lead, customer or project (newest first)" })
  notes(
    @CurrentPrincipal() principal: Principal,
    @Query({ schema: noteSubject }) query: z.output<typeof noteSubject>,
  ) {
    return this.records.notes(principal, query.subjectType, query.subjectId);
  }

  @Post("notes")
  @RequireAnyPermission(...SUBJECT_WRITE)
  @ApiOperation({ summary: "Add an internal note (append-only; never shown to customers)" })
  addNote(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Body({ schema: noteCreate }) body: z.output<typeof noteCreate>,
  ) {
    return this.records.addNote(principal, context, body);
  }

  @Get("follow-ups")
  @RequirePermission("crm.tasks.manage")
  @ApiOperation({ summary: "The follow-up calendar (OWNED_RECORD scope: your own follow-ups)" })
  calendar(
    @CurrentPrincipal() principal: Principal,
    @Query({ schema: calendarQuery }) query: z.output<typeof calendarQuery>,
  ) {
    return this.records.calendar(principal, {
      ...query,
      from: query.from ? toDate(query.from) : undefined,
      to: query.to ? toDate(query.to) : undefined,
    });
  }

  @Get("follow-ups/for")
  @RequireAnyPermission(...SUBJECT_READ)
  @ApiOperation({ summary: "Follow-ups on one enquiry or lead" })
  followUpsFor(
    @CurrentPrincipal() principal: Principal,
    @Query({ schema: followUpSubject }) query: z.output<typeof followUpSubject>,
  ) {
    return this.records.followUpsFor(principal, query.subjectType, query.subjectId);
  }

  @Post("follow-ups")
  @RequirePermission("crm.tasks.manage")
  @ApiOperation({
    summary: "Schedule a follow-up on an enquiry or lead (for yourself unless you manage others')",
  })
  createFollowUp(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Body({ schema: followUpCreate }) body: z.output<typeof followUpCreate>,
  ) {
    return this.records.createFollowUp(principal, context, { ...body, dueAt: toDate(body.dueAt) });
  }

  @Patch("follow-ups/:id")
  @RequirePermission("crm.tasks.manage")
  @ApiOperation({ summary: "Reschedule, rename or reassign an open follow-up" })
  updateFollowUp(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: followUpUpdate }) body: z.output<typeof followUpUpdate>,
  ) {
    return this.records.updateFollowUp(principal, context, params.id, {
      ...body,
      dueAt: body.dueAt ? toDate(body.dueAt) : undefined,
    });
  }

  @Post("follow-ups/:id/complete")
  @HttpCode(200)
  @RequirePermission("crm.tasks.manage")
  @ApiOperation({ summary: "Mark a follow-up done, recording the outcome" })
  complete(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: completeSchema }) body: z.output<typeof completeSchema>,
  ) {
    return this.records.completeFollowUp(principal, context, params.id, body);
  }

  @Post("follow-ups/:id/cancel")
  @HttpCode(200)
  @RequirePermission("crm.tasks.manage")
  @ApiOperation({ summary: "Cancel an open follow-up" })
  cancel(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: cancelSchema }) body: z.output<typeof cancelSchema>,
  ) {
    return this.records.cancelFollowUp(principal, context, params.id, body);
  }

  @Get("attachments")
  @RequireAnyPermission(...SUBJECT_READ)
  @ApiOperation({ summary: "Private files attached to an enquiry, lead or project" })
  attachments(
    @CurrentPrincipal() principal: Principal,
    @Query({ schema: attachmentSubject }) query: z.output<typeof attachmentSubject>,
  ) {
    return this.records.attachments(principal, query.subjectType, query.subjectId);
  }

  @Post("attachments")
  @RequireAnyPermission(...SUBJECT_WRITE)
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiConsumes(...CRM_ATTACHMENT_CONTENT_TYPES)
  @ApiOperation({
    summary: "Attach a private file (raw bytes; PDF, JPEG, PNG or WebP, verified from the content)",
    description:
      "Send the file as the request body; subjectType, subjectId and fileName go in the query string.",
  })
  upload(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Req() req: Request,
    @Query({ schema: uploadQuery }) query: z.output<typeof uploadQuery>,
  ) {
    return this.records.upload(principal, context, { ...query, bytes: req.body as unknown });
  }

  @Get("attachments/:id/file")
  @RequireAnyPermission(...SUBJECT_READ)
  @ApiOperation({ summary: "Download a private file (only for staff who may see its record)" })
  async file(
    @CurrentPrincipal() principal: Principal,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const file = await this.records.file(principal, params.id);
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Content-Disposition", disposition(file.originalName));
    return new StreamableFile(file.bytes, { type: file.mimeType, length: file.bytes.length });
  }
}

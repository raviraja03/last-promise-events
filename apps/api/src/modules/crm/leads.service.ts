import { Injectable, type OnModuleInit } from "@nestjs/common";

import type { Principal, RequestContext } from "../../common/auth/index.js";
import {
  ApiException,
  ErrorCode,
  invalidFields,
  invalidTransition,
  staleVersion,
} from "../../common/http/index.js";
import { type PageQuery, pageWindow } from "../../common/pagination/index.js";
import { Prisma, PrismaService, type PrismaTx } from "../../infrastructure/prisma/index.js";
import { AuditService } from "../audit/index.js";
import { AuthzService, type ResourceRef } from "../rbac/index.js";
import { StaffAccountsService } from "../users/index.js";
import {
  type LeadSource,
  type LeadStage,
  recordScope,
  REQUIREMENT_STATUSES,
  type RequirementCategory,
  scopeWhere,
} from "./crm-rules.js";
import { CrmSubjects, type Db } from "./crm-subjects.js";
import { type CustomerFields, CustomersService } from "./customers.service.js";

export interface LeadFields {
  title: string;
  source?: LeadSource;
  sourceDetail?: string | null;
  eventType?: string | null;
  eventDate?: Date | null;
  city?: string | null;
  guestCount?: number | null;
  budgetMinor?: number | null;
  expectedCloseOn?: Date | null;
}

export interface LeadCreateInput extends LeadFields {
  customerId?: string;
  customer?: CustomerFields;
  allowDuplicate?: boolean;
  assigneeId?: string | null;
}

export interface LeadListQuery extends PageQuery {
  q?: string;
  stage?: LeadStage[];
  source?: LeadSource;
  assignee?: string;
  customerId?: string;
}

type LeadRow = Prisma.CrmLeadGetPayload<object>;

/** Closed leads stay on the board this long after closing. */
const BOARD_CLOSED_DAYS = 30;
const BOARD_COLUMN_LIMIT = 50;

export const leadRef = (row: { assigneeId: string | null; createdById: string | null }): ResourceRef => ({
  assigneeId: row.assigneeId,
  ownerId: row.createdById,
});

function snapshot(row: LeadRow): Record<string, unknown> {
  return {
    title: row.title,
    customerId: row.customerId,
    enquiryId: row.enquiryId,
    stage: row.stage,
    source: row.source,
    sourceDetail: row.sourceDetail,
    assigneeId: row.assigneeId,
    eventType: row.eventType,
    eventDate: row.eventDate,
    city: row.city,
    guestCount: row.guestCount,
    budgetMinor: row.budgetMinor,
    expectedCloseOn: row.expectedCloseOn,
    lostReason: row.lostReason,
    version: row.version,
  };
}

export function leadSummary(
  row: LeadRow & { customer?: { id: string; fullName: string; companyName: string | null } },
  names: Map<string, string>,
) {
  return {
    id: row.id,
    title: row.title,
    stage: row.stage as LeadStage,
    source: row.source as LeadSource,
    customer: row.customer
      ? { id: row.customer.id, fullName: row.customer.fullName, companyName: row.customer.companyName }
      : { id: row.customerId },
    assignee: row.assigneeId ? { id: row.assigneeId, fullName: names.get(row.assigneeId) ?? null } : null,
    eventDate: row.eventDate,
    city: row.city,
    guestCount: row.guestCount,
    budgetMinor: row.budgetMinor === null ? null : Number(row.budgetMinor),
    expectedCloseOn: row.expectedCloseOn,
    enquiryId: row.enquiryId,
    updatedAt: row.updatedAt,
    version: row.version,
  };
}

/** Pipeline rules (D24): open stages move freely; LOST needs a reason; WON is final; reopening needs a reason. */
export function assertStageMove(from: LeadStage, to: LeadStage, reason: string | null | undefined): void {
  if (from === to) throw invalidTransition(from, `moving to ${to}`);
  if (from === "WON") throw invalidTransition(from, "moving a won lead");
  if (from === "LOST" && to === "WON") throw invalidTransition(from, "winning a lost lead (reopen it first)");
  if (to === "LOST" && !reason) throw invalidFields({ reason: "Say why the lead was lost." });
  if (from === "LOST" && !reason) throw invalidFields({ reason: "Say why the lead is being reopened." });
}

/**
 * Leads and the sales pipeline (Phase 6, D24). Scope (ADR-007): ASSIGNED_LEAD = assigned to me;
 * OWNED_RECORD = I created it. Stage changes are recorded in crm_lead_stage_history and the audit
 * trail, and run the registered stage hooks (the enquiries module mirrors them onto the website's
 * enquiry status) in the same transaction.
 */
@Injectable()
export class LeadsService implements OnModuleInit {
  private readonly prisma: PrismaService;
  private readonly authz: AuthzService;
  private readonly audit: AuditService;
  private readonly staff: StaffAccountsService;
  private readonly customers: CustomersService;
  private readonly subjects: CrmSubjects;

  constructor(
    prisma: PrismaService,
    authz: AuthzService,
    audit: AuditService,
    staff: StaffAccountsService,
    customers: CustomersService,
    subjects: CrmSubjects,
  ) {
    this.prisma = prisma;
    this.authz = authz;
    this.audit = audit;
    this.staff = staff;
    this.customers = customers;
    this.subjects = subjects;
  }

  onModuleInit(): void {
    this.subjects.register("lead", {
      readKey: "leads.read",
      writeKey: "leads.update",
      read: async (db, principal, id) => ({
        label: (await this.loadScoped(db, principal, id, "leads.read")).title,
      }),
      write: async (db, principal, id) => ({
        label: (await this.loadScoped(db, principal, id, "leads.update")).title,
      }),
    });
  }

  // ─── Scope ──────────────────────────────────────────────────────────────────────────────────────

  whereFor(principal: Principal, permission: string): Prisma.CrmLeadWhereInput {
    return scopeWhere<Prisma.CrmLeadWhereInput>(
      recordScope(this.authz.scopeFilter(principal, permission)),
      principal,
      {
        assigned: (staffId) => ({ assigneeId: staffId }),
        owned: (staffId) => ({ createdById: staffId }),
        none: { id: { in: [] } },
      },
    );
  }

  async loadScoped(db: Db, principal: Principal, id: string, permission: string): Promise<LeadRow> {
    const row = await db.crmLead.findUnique({ where: { id } });
    if (!row) throw new ApiException(ErrorCode.NOT_FOUND);
    this.authz.assertScope(principal, "leads.read", leadRef(row));
    if (permission !== "leads.read") this.authz.assertScope(principal, permission, leadRef(row));
    return row;
  }

  /** For proposals: the lead a proposal belongs to, checked with a proposals.* permission. */
  async loadForProposal(db: Db, principal: Principal, id: string, permission: string): Promise<LeadRow> {
    const row = await db.crmLead.findUnique({ where: { id } });
    if (!row) throw new ApiException(ErrorCode.NOT_FOUND);
    this.authz.assertScope(principal, "proposals.read", leadRef(row));
    if (permission !== "proposals.read") this.authz.assertScope(principal, permission, leadRef(row));
    return row;
  }

  // ─── Reading ────────────────────────────────────────────────────────────────────────────────────

  private listWhere(
    principal: Principal,
    query: Omit<LeadListQuery, "page" | "pageSize">,
  ): Prisma.CrmLeadWhereInput {
    const assignee =
      query.assignee === "me"
        ? { assigneeId: principal.id }
        : query.assignee === "unassigned"
          ? { assigneeId: null }
          : query.assignee
            ? { assigneeId: query.assignee }
            : {};
    return {
      AND: [
        this.whereFor(principal, "leads.read"),
        query.stage ? { stage: { in: query.stage } } : {},
        query.source ? { source: query.source } : {},
        query.customerId ? { customerId: query.customerId } : {},
        assignee,
        query.q
          ? {
              OR: [
                { title: { contains: query.q, mode: "insensitive" } },
                { customer: { fullName: { contains: query.q, mode: "insensitive" } } },
                { customer: { companyName: { contains: query.q, mode: "insensitive" } } },
                { city: { contains: query.q, mode: "insensitive" } },
              ],
            }
          : {},
      ],
    };
  }

  async list(principal: Principal, query: LeadListQuery) {
    const where = this.listWhere(principal, query);
    const [rows, total] = await Promise.all([
      this.prisma.client.crmLead.findMany({
        where,
        include: { customer: true },
        orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
        ...pageWindow(query),
      }),
      this.prisma.client.crmLead.count({ where }),
    ]);
    const names = await this.staff.namesOf(rows.map((row) => row.assigneeId));
    return { items: rows.map((row) => leadSummary(row, names)), total };
  }

  /** The pipeline board: open stages, plus leads won or lost in the last 30 days. */
  async board(principal: Principal, query: { assignee?: string; q?: string }) {
    const since = new Date(Date.now() - BOARD_CLOSED_DAYS * 86_400_000);
    const base = this.listWhere(principal, query);
    const columns = await Promise.all(
      (["NEW", "CONTACTED", "QUALIFIED", "PROPOSAL", "NEGOTIATION", "WON", "LOST"] as const).map(
        async (stage) => {
          const where: Prisma.CrmLeadWhereInput = {
            AND: [
              base,
              { stage },
              stage === "WON"
                ? { wonAt: { gte: since } }
                : stage === "LOST"
                  ? { lostAt: { gte: since } }
                  : {},
            ],
          };
          const [rows, count] = await Promise.all([
            this.prisma.client.crmLead.findMany({
              where,
              include: { customer: true },
              orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
              take: BOARD_COLUMN_LIMIT,
            }),
            this.prisma.client.crmLead.count({ where }),
          ]);
          return { stage, count, rows };
        },
      ),
    );
    const names = await this.staff.namesOf(
      columns.flatMap((column) => column.rows.map((row) => row.assigneeId)),
    );
    return {
      closedWithinDays: BOARD_CLOSED_DAYS,
      columns: columns.map((column) => ({
        stage: column.stage,
        count: column.count,
        items: column.rows.map((row) => leadSummary(row, names)),
      })),
    };
  }

  async detail(principal: Principal, id: string) {
    const row = await this.loadScoped(this.prisma.client, principal, id, "leads.read");
    const [customer, requirements, history, proposals] = await Promise.all([
      this.prisma.client.crmCustomer.findUniqueOrThrow({ where: { id: row.customerId } }),
      this.prisma.client.crmRequirement.findMany({
        where: { leadId: id },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      }),
      this.prisma.client.crmLeadStageHistory.findMany({
        where: { leadId: id },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      }),
      this.authz.decide(principal, "proposals.read", leadRef(row)).allowed
        ? this.prisma.client.crmProposal.findMany({ where: { leadId: id }, orderBy: [{ number: "desc" }] })
        : Promise.resolve(null),
    ]);
    const names = await this.staff.namesOf([
      row.assigneeId,
      row.createdById,
      ...history.map((entry) => entry.actorId),
    ]);
    return {
      ...leadSummary({ ...row, customer }, names),
      sourceDetail: row.sourceDetail,
      eventType: row.eventType,
      lostReason: row.lostReason,
      wonAt: row.wonAt,
      lostAt: row.lostAt,
      createdBy: row.createdById
        ? { id: row.createdById, fullName: names.get(row.createdById) ?? null }
        : null,
      createdAt: row.createdAt,
      customer: {
        id: customer.id,
        kind: customer.kind,
        fullName: customer.fullName,
        companyName: customer.companyName,
        email: customer.email,
        phone: customer.phone,
        city: customer.city,
        status: customer.status,
        mergedIntoId: customer.mergedIntoId,
      },
      requirements: requirements.map((entry) => ({
        id: entry.id,
        category: entry.category as RequirementCategory,
        description: entry.description,
        quantity: entry.quantity,
        status: entry.status,
        sortOrder: entry.sortOrder,
      })),
      stageHistory: history.map((entry) => ({
        id: entry.id,
        fromStage: entry.fromStage,
        toStage: entry.toStage,
        reason: entry.reason,
        actor: entry.actorId ? { id: entry.actorId, fullName: names.get(entry.actorId) ?? null } : null,
        createdAt: entry.createdAt,
      })),
      /** null when the caller may not see proposals. */
      proposals:
        proposals?.map((proposal) => ({
          id: proposal.id,
          number: proposal.number,
          title: proposal.title,
          status: proposal.status,
          revision: proposal.revision,
          totalMinor: Number(proposal.totalMinor),
          validUntil: proposal.validUntil,
        })) ?? null,
    };
  }

  async activity(principal: Principal, id: string) {
    await this.loadScoped(this.prisma.client, principal, id, "leads.read");
    return { audit: await this.staff.withActorNames(await this.audit.listForTarget("lead", id)) };
  }

  // ─── Writing ────────────────────────────────────────────────────────────────────────────────────

  /** An assignee must be an active staff member; assigning to someone else needs leads.assign. */
  private async resolveAssignee(
    db: Db,
    principal: Principal,
    assigneeId: string | null | undefined,
  ): Promise<string | null> {
    if (assigneeId === undefined) return principal.id;
    if (
      assigneeId !== null &&
      assigneeId !== principal.id &&
      !this.authz.decide(principal, "leads.assign").allowed
    ) {
      throw new ApiException(ErrorCode.FORBIDDEN, {
        message: "Assigning a lead to someone else needs the right to assign leads.",
        fields: { assigneeId: "You may only assign the lead to yourself." },
        details: [{ path: "assigneeId", message: "needs leads.assign", code: "OUT_OF_SCOPE" }],
      });
    }
    if (assigneeId === null && !this.authz.decide(principal, "leads.assign").allowed) return principal.id;
    if (assigneeId && !(await this.staff.allActive([assigneeId], db as PrismaTx))) {
      throw invalidFields({ assigneeId: "Choose an active staff member." });
    }
    return assigneeId;
  }

  private assertLeadFields(input: Partial<LeadFields>): void {
    if (input.eventDate && input.expectedCloseOn && input.expectedCloseOn > input.eventDate) {
      throw invalidFields({ expectedCloseOn: "The deal should close before the event date." });
    }
  }

  /**
   * Creates a lead inside the caller's transaction: with an existing customer (which the caller must be
   * able to see) or a new one (needs customers.manage; duplicates refused unless confirmed).
   */
  async createIn(
    tx: PrismaTx,
    principal: Principal,
    context: RequestContext,
    input: LeadCreateInput,
    options: { enquiryId?: string; permissionKey: string; initialStage?: "NEW" | "QUALIFIED" },
  ): Promise<LeadRow> {
    const stage = options.initialStage ?? "NEW";
    this.assertLeadFields(input);
    let customerId: string;
    if (input.customerId) {
      const customer = await this.customers
        .loadScoped(tx, principal, input.customerId, "customers.read")
        .catch((error: unknown) => {
          if (error instanceof ApiException && error.code === ErrorCode.NOT_FOUND) {
            throw invalidFields({ customerId: "Choose a customer you can see." });
          }
          throw error;
        });
      if (customer.status !== "ACTIVE") {
        throw invalidFields({ customerId: "That profile was merged; choose the surviving profile." });
      }
      customerId = customer.id;
    } else if (input.customer) {
      if (!this.authz.decide(principal, "customers.manage").allowed) {
        throw new ApiException(ErrorCode.FORBIDDEN, {
          message:
            "Creating a customer profile needs the right to manage customers. Choose an existing customer.",
          details: [{ path: "customer", message: "needs customers.manage", code: "OUT_OF_SCOPE" }],
        });
      }
      customerId = (
        await this.customers.createIn(tx, principal, context, input.customer, {
          allowDuplicate: input.allowDuplicate ?? false,
          permissionKey: options.permissionKey,
        })
      ).id;
    } else {
      throw invalidFields({ customerId: "Choose a customer or enter the customer's details." });
    }
    const assigneeId = await this.resolveAssignee(tx, principal, input.assigneeId);
    const row = await tx.crmLead.create({
      data: {
        title: input.title,
        customerId,
        enquiryId: options.enquiryId ?? null,
        stage,
        source: input.source ?? "OTHER",
        sourceDetail: input.sourceDetail ?? null,
        assigneeId,
        assignedAt: assigneeId ? new Date() : null,
        eventType: input.eventType ?? null,
        eventDate: input.eventDate ?? null,
        city: input.city ?? null,
        guestCount: input.guestCount ?? null,
        budgetMinor:
          input.budgetMinor === undefined || input.budgetMinor === null ? null : BigInt(input.budgetMinor),
        expectedCloseOn: input.expectedCloseOn ?? null,
        createdById: principal.id,
        updatedById: principal.id,
      },
    });
    await tx.crmLeadStageHistory.create({
      data: { leadId: row.id, fromStage: null, toStage: stage, actorId: principal.id },
    });
    await this.audit.record(
      context,
      {
        action: options.enquiryId ? "lead.converted_from_enquiry" : "lead.created",
        targetType: "lead",
        targetId: row.id,
        permissionKey: options.permissionKey,
        after: snapshot(row),
      },
      tx,
    );
    return row;
  }

  async create(principal: Principal, context: RequestContext, input: LeadCreateInput) {
    const row = await this.prisma.client.$transaction((tx) =>
      this.createIn(tx, principal, context, input, { permissionKey: "leads.create" }),
    );
    return this.detail(principal, row.id);
  }

  private async bump(
    tx: PrismaTx,
    principal: Principal,
    id: string,
    version: number,
    data: Prisma.CrmLeadUncheckedUpdateManyInput,
  ): Promise<LeadRow> {
    const { count } = await tx.crmLead.updateMany({
      where: { id, version },
      data: { ...data, version: { increment: 1 }, updatedById: principal.id },
    });
    if (count === 0) throw staleVersion();
    return tx.crmLead.findUniqueOrThrow({ where: { id } });
  }

  async update(
    principal: Principal,
    context: RequestContext,
    id: string,
    input: Partial<LeadFields> & { version: number },
  ) {
    await this.prisma.client.$transaction(async (tx) => {
      const before = await this.loadScoped(tx, principal, id, "leads.update");
      if (before.stage === "LOST") throw invalidTransition(before.stage, "editing (reopen the lead first)");
      this.assertLeadFields({
        eventDate: input.eventDate === undefined ? before.eventDate : input.eventDate,
        expectedCloseOn: input.expectedCloseOn === undefined ? before.expectedCloseOn : input.expectedCloseOn,
      });
      const { version, budgetMinor, ...fields } = input;
      const after = await this.bump(tx, principal, id, version, {
        ...fields,
        ...(budgetMinor === undefined
          ? {}
          : { budgetMinor: budgetMinor === null ? null : BigInt(budgetMinor) }),
      });
      await this.audit.record(
        context,
        {
          action: "lead.updated",
          targetType: "lead",
          targetId: id,
          permissionKey: "leads.update",
          before: snapshot(before),
          after: snapshot(after),
        },
        tx,
      );
    });
    return this.detail(principal, id);
  }

  async assign(
    principal: Principal,
    context: RequestContext,
    id: string,
    input: { assigneeId: string | null; version: number; reason?: string },
  ) {
    await this.prisma.client.$transaction(async (tx) => {
      const before = await this.loadScoped(tx, principal, id, "leads.read");
      this.authz.assertScope(principal, "leads.assign", leadRef(before));
      if (input.assigneeId && !(await this.staff.allActive([input.assigneeId], tx))) {
        throw invalidFields({ assigneeId: "Choose an active staff member." });
      }
      if (before.assigneeId === input.assigneeId) return;
      const after = await this.bump(tx, principal, id, input.version, {
        assigneeId: input.assigneeId,
        assignedAt: input.assigneeId ? new Date() : null,
      });
      await this.audit.record(
        context,
        {
          action: "lead.assigned",
          targetType: "lead",
          targetId: id,
          permissionKey: "leads.assign",
          before: { assigneeId: before.assigneeId },
          after: { assigneeId: after.assigneeId },
          reason: input.reason ?? null,
        },
        tx,
      );
    });
    return this.detail(principal, id);
  }

  /** Moves a lead (already loaded and checked by the caller) to a stage, inside the caller's transaction. */
  async moveIn(
    tx: PrismaTx,
    principal: Principal,
    context: RequestContext,
    lead: LeadRow,
    input: { stage: LeadStage; reason?: string | null; version: number; permissionKey: string },
  ): Promise<LeadRow> {
    const from = lead.stage as LeadStage;
    const reason = input.reason?.trim() || null;
    assertStageMove(from, input.stage, reason);
    const now = new Date();
    const after = await this.bump(tx, principal, lead.id, input.version, {
      stage: input.stage,
      wonAt: input.stage === "WON" ? now : null,
      lostAt: input.stage === "LOST" ? now : null,
      lostReason: input.stage === "LOST" ? reason : null,
    });
    await tx.crmLeadStageHistory.create({
      data: { leadId: lead.id, fromStage: from, toStage: input.stage, reason, actorId: principal.id },
    });
    await this.audit.record(
      context,
      {
        action: "lead.stage_changed",
        targetType: "lead",
        targetId: lead.id,
        permissionKey: input.permissionKey,
        before: { stage: from },
        after: { stage: input.stage },
        reason,
      },
      tx,
    );
    await this.subjects.leadStageChanged(tx, {
      leadId: lead.id,
      enquiryId: lead.enquiryId,
      from,
      to: input.stage,
      actorId: principal.id,
      reason,
    });
    return after;
  }

  async moveStage(
    principal: Principal,
    context: RequestContext,
    id: string,
    input: { stage: LeadStage; reason?: string; version: number },
  ) {
    await this.prisma.client.$transaction(async (tx) => {
      const lead = await this.loadScoped(tx, principal, id, "leads.update");
      await this.moveIn(tx, principal, context, lead, { ...input, permissionKey: "leads.update" });
    });
    return this.detail(principal, id);
  }

  // ─── Requirements ───────────────────────────────────────────────────────────────────────────────

  async addRequirement(
    principal: Principal,
    context: RequestContext,
    leadId: string,
    input: {
      category: RequirementCategory;
      description: string;
      quantity?: number | null;
      status?: (typeof REQUIREMENT_STATUSES)[number];
    },
  ) {
    await this.prisma.client.$transaction(async (tx) => {
      const lead = await this.loadScoped(tx, principal, leadId, "leads.update");
      if (lead.stage === "LOST") throw invalidTransition(lead.stage, "adding requirements");
      const last = await tx.crmRequirement.aggregate({ where: { leadId }, _max: { sortOrder: true } });
      const row = await tx.crmRequirement.create({
        data: {
          leadId,
          category: input.category,
          description: input.description,
          quantity: input.quantity ?? null,
          status: input.status ?? "OPEN",
          sortOrder: (last._max.sortOrder ?? -1) + 1,
        },
      });
      await this.audit.record(
        context,
        {
          action: "lead.requirement_added",
          targetType: "lead",
          targetId: leadId,
          permissionKey: "leads.update",
          after: {
            requirementId: row.id,
            category: row.category,
            description: row.description,
            quantity: row.quantity,
          },
        },
        tx,
      );
    });
    return this.detail(principal, leadId);
  }

  async updateRequirement(
    principal: Principal,
    context: RequestContext,
    leadId: string,
    requirementId: string,
    input: {
      category?: RequirementCategory;
      description?: string;
      quantity?: number | null;
      status?: (typeof REQUIREMENT_STATUSES)[number];
    },
  ) {
    await this.prisma.client.$transaction(async (tx) => {
      await this.loadScoped(tx, principal, leadId, "leads.update");
      const before = await tx.crmRequirement.findUnique({ where: { id: requirementId } });
      if (!before || before.leadId !== leadId) throw new ApiException(ErrorCode.NOT_FOUND);
      const after = await tx.crmRequirement.update({ where: { id: requirementId }, data: input });
      await this.audit.record(
        context,
        {
          action: "lead.requirement_updated",
          targetType: "lead",
          targetId: leadId,
          permissionKey: "leads.update",
          before: {
            requirementId,
            category: before.category,
            description: before.description,
            quantity: before.quantity,
            status: before.status,
          },
          after: {
            requirementId,
            category: after.category,
            description: after.description,
            quantity: after.quantity,
            status: after.status,
          },
        },
        tx,
      );
    });
    return this.detail(principal, leadId);
  }

  async removeRequirement(
    principal: Principal,
    context: RequestContext,
    leadId: string,
    requirementId: string,
  ) {
    await this.prisma.client.$transaction(async (tx) => {
      await this.loadScoped(tx, principal, leadId, "leads.update");
      const before = await tx.crmRequirement.findUnique({ where: { id: requirementId } });
      if (!before || before.leadId !== leadId) throw new ApiException(ErrorCode.NOT_FOUND);
      await tx.crmRequirement.delete({ where: { id: requirementId } });
      await this.audit.record(
        context,
        {
          action: "lead.requirement_removed",
          targetType: "lead",
          targetId: leadId,
          permissionKey: "leads.update",
          before: { requirementId, category: before.category, description: before.description },
        },
        tx,
      );
    });
    return this.detail(principal, leadId);
  }

  // ─── For the operations module ──────────────────────────────────────────────────────────────────

  /** A won lead's facts for starting a project (operations checks its own permissions). */
  async wonLeadForProject(db: Db, leadId: string) {
    const lead = await db.crmLead.findUnique({
      where: { id: leadId },
      include: { customer: true, requirements: { orderBy: [{ sortOrder: "asc" }] } },
    });
    if (!lead) throw invalidFields({ leadId: "Choose a won lead." });
    if (lead.stage !== "WON") throw invalidFields({ leadId: "Only a won lead can become a project." });
    return {
      id: lead.id,
      title: lead.title,
      customerId: lead.customerId,
      customerName: lead.customer.fullName,
      eventDate: lead.eventDate,
      city: lead.city,
      guestCount: lead.guestCount,
      assigneeId: lead.assigneeId,
      requirements: lead.requirements.map((entry) => ({
        category: entry.category as RequirementCategory,
        description: entry.description,
        quantity: entry.quantity,
        status: entry.status,
      })),
    };
  }

  /** Recently won leads, newest first (operations offers those without a project). */
  async wonLeads(limit = 200) {
    const rows = await this.prisma.client.crmLead.findMany({
      where: { stage: "WON" },
      include: { customer: true },
      orderBy: [{ wonAt: "desc" }, { id: "asc" }],
      take: limit,
    });
    return rows.map((row) => ({
      id: row.id,
      title: row.title,
      customerName: row.customer.fullName,
      eventDate: row.eventDate,
      city: row.city,
      wonAt: row.wonAt,
    }));
  }
}

import { Injectable } from "@nestjs/common";

import type { Principal, RequestContext } from "../../common/auth/index.js";
import {
  ApiException,
  ErrorCode,
  invalidFields,
  invalidTransition,
  isUniqueViolation,
  staleVersion,
} from "../../common/http/index.js";
import { type PageQuery, pageWindow } from "../../common/pagination/index.js";
import { Prisma, PrismaService, type PrismaTx } from "../../infrastructure/prisma/index.js";
import { AuditService } from "../audit/index.js";
import { AuthzService } from "../rbac/index.js";
import { StaffAccountsService } from "../users/index.js";
import { type LeadStage, lineTax, type ProposalStatus, proposalTotals } from "./crm-rules.js";
import { LeadsService } from "./leads.service.js";

export interface ProposalFields {
  title: string;
  validUntil?: Date | null;
  introduction?: string | null;
  terms?: string | null;
}

export interface ProposalItemInput {
  description: string;
  quantity: number;
  unitPriceMinor: number;
  taxRateBp: number;
}

export interface ProposalListQuery extends PageQuery {
  q?: string;
  status?: ProposalStatus[];
  leadId?: string;
}

/** Lead stages that sending a proposal moves forward to PROPOSAL. */
const BEFORE_PROPOSAL: readonly LeadStage[] = ["NEW", "CONTACTED", "QUALIFIED"];

const ITEMS = { orderBy: [{ sortOrder: "asc" as const }, { id: "asc" as const }] };
type ProposalRow = Prisma.CrmProposalGetPayload<{ include: { items: true } }>;

function itemView(item: ProposalRow["items"][number]) {
  const unit = item.unitPriceMinor;
  return {
    id: item.id,
    description: item.description,
    quantity: item.quantity,
    unitPriceMinor: Number(unit),
    taxRateBp: item.taxRateBp,
    subtotalMinor: Number(unit * BigInt(item.quantity)),
    taxMinor: Number(lineTax({ quantity: item.quantity, unitPriceMinor: unit, taxRateBp: item.taxRateBp })),
  };
}

function snapshot(row: ProposalRow) {
  return {
    number: row.number,
    title: row.title,
    status: row.status,
    revision: row.revision,
    validUntil: row.validUntil,
    introduction: row.introduction,
    terms: row.terms,
    currency: row.currency,
    subtotalMinor: Number(row.subtotalMinor),
    taxMinor: Number(row.taxMinor),
    totalMinor: Number(row.totalMinor),
    items: row.items.map(itemView),
  };
}

/** Today's date in India (proposal validity is a calendar date, D24). */
function todayInIndia(now = new Date()): Date {
  const local = new Date(now.getTime() + 330 * 60_000);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()));
}

/**
 * Proposals (Phase 6, D24: quote only, staff-recorded). Items carry a staff-entered tax rate; totals are
 * computed here, never taken from the client. DRAFT is editable; sending freezes a numbered revision;
 * the customer's answer is recorded by staff. No customer link, no discount approval, no payment.
 * Access follows the lead: proposals.* checked at the lead's ASSIGNED_LEAD / OWNED_RECORD scope.
 */
@Injectable()
export class ProposalsService {
  private readonly prisma: PrismaService;
  private readonly authz: AuthzService;
  private readonly audit: AuditService;
  private readonly staff: StaffAccountsService;
  private readonly leads: LeadsService;

  constructor(
    prisma: PrismaService,
    authz: AuthzService,
    audit: AuditService,
    staff: StaffAccountsService,
    leads: LeadsService,
  ) {
    this.prisma = prisma;
    this.authz = authz;
    this.audit = audit;
    this.staff = staff;
    this.leads = leads;
  }

  private async loadScoped(
    db: PrismaTx | PrismaService["client"],
    principal: Principal,
    id: string,
    permission: string,
  ) {
    const row = await db.crmProposal.findUnique({ where: { id }, include: { items: ITEMS } });
    if (!row) throw new ApiException(ErrorCode.NOT_FOUND);
    const lead = await this.leads.loadForProposal(db, principal, row.leadId, permission);
    return { row, lead };
  }

  async list(principal: Principal, query: ProposalListQuery) {
    const where: Prisma.CrmProposalWhereInput = {
      AND: [
        { lead: this.leads.whereFor(principal, "proposals.read") },
        query.status ? { status: { in: query.status } } : {},
        query.leadId ? { leadId: query.leadId } : {},
        query.q
          ? {
              OR: [
                { title: { contains: query.q, mode: "insensitive" } },
                { lead: { title: { contains: query.q, mode: "insensitive" } } },
                { lead: { customer: { fullName: { contains: query.q, mode: "insensitive" } } } },
              ],
            }
          : {},
      ],
    };
    const [rows, total] = await Promise.all([
      this.prisma.client.crmProposal.findMany({
        where,
        include: { lead: { include: { customer: true } } },
        orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
        ...pageWindow(query),
      }),
      this.prisma.client.crmProposal.count({ where }),
    ]);
    return {
      items: rows.map((row) => ({
        id: row.id,
        number: row.number,
        title: row.title,
        status: row.status as ProposalStatus,
        revision: row.revision,
        validUntil: row.validUntil,
        totalMinor: Number(row.totalMinor),
        currency: row.currency,
        sentAt: row.sentAt,
        lead: { id: row.lead.id, title: row.lead.title, stage: row.lead.stage },
        customer: { id: row.lead.customer.id, fullName: row.lead.customer.fullName },
        updatedAt: row.updatedAt,
      })),
      total,
    };
  }

  async detail(principal: Principal, id: string) {
    const { row, lead } = await this.loadScoped(this.prisma.client, principal, id, "proposals.read");
    const [revisions, customer] = await Promise.all([
      this.prisma.client.crmProposalRevision.findMany({
        where: { proposalId: id },
        orderBy: [{ revision: "desc" }],
      }),
      this.prisma.client.crmCustomer.findUniqueOrThrow({ where: { id: lead.customerId } }),
    ]);
    const names = await this.staff.namesOf([row.createdById, ...revisions.map((entry) => entry.sentById)]);
    return {
      id: row.id,
      number: row.number,
      title: row.title,
      status: row.status as ProposalStatus,
      revision: row.revision,
      validUntil: row.validUntil,
      introduction: row.introduction,
      terms: row.terms,
      currency: row.currency,
      subtotalMinor: Number(row.subtotalMinor),
      taxMinor: Number(row.taxMinor),
      totalMinor: Number(row.totalMinor),
      sentAt: row.sentAt,
      decidedAt: row.decidedAt,
      decisionNote: row.decisionNote,
      items: row.items.map(itemView),
      lead: { id: lead.id, title: lead.title, stage: lead.stage as LeadStage },
      customer: { id: customer.id, fullName: customer.fullName, companyName: customer.companyName },
      revisions: revisions.map((entry) => ({
        revision: entry.revision,
        subtotalMinor: Number(entry.subtotalMinor),
        taxMinor: Number(entry.taxMinor),
        totalMinor: Number(entry.totalMinor),
        sentAt: entry.sentAt,
        sentBy: entry.sentById ? { id: entry.sentById, fullName: names.get(entry.sentById) ?? null } : null,
        snapshot: entry.snapshot,
      })),
      createdBy: row.createdById
        ? { id: row.createdById, fullName: names.get(row.createdById) ?? null }
        : null,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      version: row.version,
    };
  }

  private async write<T>(run: (tx: PrismaTx) => Promise<T>): Promise<T> {
    try {
      return await this.prisma.client.$transaction(run);
    } catch (error) {
      // Two proposals numbered at once for the same lead: the loser retries.
      if (isUniqueViolation(error)) throw staleVersion();
      throw error;
    }
  }

  private async bump(
    tx: PrismaTx,
    principal: Principal,
    id: string,
    version: number,
    data: Prisma.CrmProposalUncheckedUpdateManyInput,
  ): Promise<ProposalRow> {
    const { count } = await tx.crmProposal.updateMany({
      where: { id, version },
      data: { ...data, version: { increment: 1 }, updatedById: principal.id },
    });
    if (count === 0) throw staleVersion();
    return tx.crmProposal.findUniqueOrThrow({ where: { id }, include: { items: ITEMS } });
  }

  private async record(
    tx: PrismaTx,
    context: RequestContext,
    leadId: string,
    action: string,
    permissionKey: string,
    entry: { proposalId: string; before?: unknown; after?: unknown; reason?: string | null },
  ) {
    // Audited under the lead, so its activity shows the whole sales story.
    await this.audit.record(
      context,
      {
        action,
        targetType: "lead",
        targetId: leadId,
        permissionKey,
        before:
          entry.before === undefined
            ? undefined
            : { proposalId: entry.proposalId, ...(entry.before as object) },
        after:
          entry.after === undefined
            ? undefined
            : { proposalId: entry.proposalId, ...(entry.after as object) },
        reason: entry.reason ?? null,
      },
      tx,
    );
  }

  async create(principal: Principal, context: RequestContext, leadId: string, input: ProposalFields) {
    const id = await this.write(async (tx) => {
      const lead = await this.leads.loadForProposal(tx, principal, leadId, "proposals.manage");
      if (lead.stage === "WON" || lead.stage === "LOST")
        throw invalidTransition(lead.stage, "drafting a proposal");
      const last = await tx.crmProposal.aggregate({ where: { leadId }, _max: { number: true } });
      const row = await tx.crmProposal.create({
        data: {
          leadId,
          number: (last._max.number ?? 0) + 1,
          title: input.title,
          validUntil: input.validUntil ?? null,
          introduction: input.introduction ?? null,
          terms: input.terms ?? null,
          createdById: principal.id,
          updatedById: principal.id,
        },
        include: { items: true },
      });
      await this.record(tx, context, leadId, "proposal.created", "proposals.manage", {
        proposalId: row.id,
        after: snapshot(row),
      });
      return row.id;
    });
    return this.detail(principal, id);
  }

  async update(
    principal: Principal,
    context: RequestContext,
    id: string,
    input: Partial<ProposalFields> & { version: number },
  ) {
    await this.write(async (tx) => {
      const { row: before, lead } = await this.loadScoped(tx, principal, id, "proposals.manage");
      if (before.status !== "DRAFT") throw invalidTransition(before.status, "editing");
      const { version, ...fields } = input;
      const after = await this.bump(tx, principal, id, version, fields);
      await this.record(tx, context, lead.id, "proposal.updated", "proposals.manage", {
        proposalId: id,
        before: snapshot(before),
        after: snapshot(after),
      });
    });
    return this.detail(principal, id);
  }

  /** Replaces the line items (DRAFT only) and recomputes the totals. */
  async replaceItems(
    principal: Principal,
    context: RequestContext,
    id: string,
    input: { version: number; items: ProposalItemInput[] },
  ) {
    await this.write(async (tx) => {
      const { row: before, lead } = await this.loadScoped(tx, principal, id, "proposals.manage");
      if (before.status !== "DRAFT") throw invalidTransition(before.status, "editing items");
      const lines = input.items.map((item) => ({
        quantity: item.quantity,
        unitPriceMinor: BigInt(item.unitPriceMinor),
        taxRateBp: item.taxRateBp,
      }));
      const totals = proposalTotals(lines);
      if (totals.totalMinor > BigInt(Number.MAX_SAFE_INTEGER)) {
        throw invalidFields({ items: "The proposal total is too large." });
      }
      await tx.crmProposalItem.deleteMany({ where: { proposalId: id } });
      await tx.crmProposalItem.createMany({
        data: input.items.map((item, index) => ({
          proposalId: id,
          description: item.description,
          quantity: item.quantity,
          unitPriceMinor: BigInt(item.unitPriceMinor),
          taxRateBp: item.taxRateBp,
          sortOrder: index,
        })),
      });
      const after = await this.bump(tx, principal, id, input.version, totals);
      await this.record(tx, context, lead.id, "proposal.items_replaced", "proposals.manage", {
        proposalId: id,
        before: { items: before.items.map(itemView), totalMinor: Number(before.totalMinor) },
        after: { items: after.items.map(itemView), totalMinor: Number(after.totalMinor) },
      });
    });
    return this.detail(principal, id);
  }

  /** DRAFT → SENT: freezes the revision. Early-stage leads move to PROPOSAL. */
  async send(principal: Principal, context: RequestContext, id: string, input: { version: number }) {
    await this.write(async (tx) => {
      const { row, lead } = await this.loadScoped(tx, principal, id, "proposals.send");
      if (row.status !== "DRAFT") throw invalidTransition(row.status, "sending");
      if (lead.stage === "WON" || lead.stage === "LOST")
        throw invalidTransition(lead.stage, "sending a proposal");
      const problems: Record<string, string> = {};
      if (row.items.length === 0) problems.items = "Add at least one line item.";
      if (!row.validUntil) problems.validUntil = "Set the date the quote is valid until.";
      else if (row.validUntil < todayInIndia()) problems.validUntil = "The validity date has passed.";
      if (Object.keys(problems).length > 0)
        throw invalidFields(problems, "This proposal is not ready to send.");
      const now = new Date();
      const after = await this.bump(tx, principal, id, input.version, {
        status: "SENT",
        sentAt: now,
        decidedAt: null,
        decisionNote: null,
      });
      await tx.crmProposalRevision.create({
        data: {
          proposalId: id,
          revision: after.revision,
          snapshot: snapshot(after) as unknown as Prisma.InputJsonValue,
          subtotalMinor: after.subtotalMinor,
          taxMinor: after.taxMinor,
          totalMinor: after.totalMinor,
          sentAt: now,
          sentById: principal.id,
        },
      });
      await this.record(tx, context, lead.id, "proposal.sent", "proposals.send", {
        proposalId: id,
        after: {
          revision: after.revision,
          totalMinor: Number(after.totalMinor),
          validUntil: after.validUntil,
        },
      });
      if (BEFORE_PROPOSAL.includes(lead.stage as LeadStage)) {
        await this.leads.moveIn(tx, principal, context, lead, {
          stage: "PROPOSAL",
          reason: `Proposal ${after.number} sent`,
          version: lead.version,
          permissionKey: "proposals.send",
        });
      }
    });
    return this.detail(principal, id);
  }

  /** SENT → ACCEPTED or REJECTED, as the customer answered (recorded by staff). */
  async decide(
    principal: Principal,
    context: RequestContext,
    id: string,
    input: { outcome: "ACCEPTED" | "REJECTED"; note?: string | null; version: number },
  ) {
    await this.write(async (tx) => {
      const { row, lead } = await this.loadScoped(tx, principal, id, "proposals.send");
      if (row.status !== "SENT")
        throw invalidTransition(row.status, `marking ${input.outcome.toLowerCase()}`);
      await this.bump(tx, principal, id, input.version, {
        status: input.outcome,
        decidedAt: new Date(),
        decisionNote: input.note ?? null,
      });
      await this.record(
        tx,
        context,
        lead.id,
        input.outcome === "ACCEPTED" ? "proposal.accepted" : "proposal.rejected",
        "proposals.send",
        {
          proposalId: id,
          before: { status: row.status },
          after: { status: input.outcome },
          reason: input.note ?? null,
        },
      );
    });
    return this.detail(principal, id);
  }

  /** SENT or REJECTED → a new DRAFT revision (the sent revision stays frozen). */
  async revise(principal: Principal, context: RequestContext, id: string, input: { version: number }) {
    await this.write(async (tx) => {
      const { row, lead } = await this.loadScoped(tx, principal, id, "proposals.manage");
      if (row.status !== "SENT" && row.status !== "REJECTED") throw invalidTransition(row.status, "revising");
      if (lead.stage === "WON" || lead.stage === "LOST")
        throw invalidTransition(lead.stage, "revising a proposal");
      const after = await this.bump(tx, principal, id, input.version, {
        status: "DRAFT",
        revision: { increment: 1 },
        decidedAt: null,
        decisionNote: null,
      });
      await this.record(tx, context, lead.id, "proposal.revised", "proposals.manage", {
        proposalId: id,
        before: { status: row.status, revision: row.revision },
        after: { status: "DRAFT", revision: after.revision },
      });
    });
    return this.detail(principal, id);
  }

  async withdraw(
    principal: Principal,
    context: RequestContext,
    id: string,
    input: { reason: string; version: number },
  ) {
    await this.write(async (tx) => {
      const { row, lead } = await this.loadScoped(tx, principal, id, "proposals.manage");
      if (row.status !== "DRAFT" && row.status !== "SENT") throw invalidTransition(row.status, "withdrawing");
      await this.bump(tx, principal, id, input.version, { status: "WITHDRAWN", decisionNote: input.reason });
      await this.record(tx, context, lead.id, "proposal.withdrawn", "proposals.manage", {
        proposalId: id,
        before: { status: row.status },
        after: { status: "WITHDRAWN" },
        reason: input.reason,
      });
    });
    return this.detail(principal, id);
  }
}

import { createHash, randomBytes, randomUUID } from "node:crypto";

import { Injectable, type OnModuleInit } from "@nestjs/common";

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
import {
  CrmRecordsService,
  CrmSubjects,
  type CustomerFieldsInput,
  type Db,
  LEAD_SOURCES,
  type LeadSource,
  LeadsService,
  normalisePhone,
  recordScope,
  scopeWhere,
} from "../crm/index.js";
import { AuthzService, type ResourceRef } from "../rbac/index.js";
import { StaffAccountsService } from "../users/index.js";
import {
  BUDGET_BANDS,
  CONTACT_METHODS,
  CONVERTIBLE,
  ENQUIRY_TRANSITIONS,
  type EnquiryPriority,
  type EnquiryStatus,
  LEAD_TO_ENQUIRY,
  SERVICE_CATEGORIES,
  VENUE_STATUSES,
} from "./enquiry-rules.js";

export interface EnquiryListQuery extends PageQuery {
  q?: string;
  status?: EnquiryStatus[];
  priority?: EnquiryPriority[];
  source?: LeadSource;
  assignee?: string;
  serviceCategory?: (typeof SERVICE_CATEGORIES)[number];
  createdFrom?: Date;
  createdTo?: Date;
}

/** An enquiry taken by staff (phone, walk-in, referral…): the website form's fields, plus the channel. */
export interface StaffEnquiryInput {
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  preferredContactMethod: (typeof CONTACT_METHODS)[number];
  companyName?: string | null;
  serviceCategory: (typeof SERVICE_CATEGORIES)[number];
  eventType: string;
  eventDate?: Date | null;
  dateFlexible?: boolean;
  eventCity: string;
  eventLocation?: string | null;
  expectedGuests?: number | null;
  estimatedBudget?: (typeof BUDGET_BANDS)[number] | null;
  venueStatus: (typeof VENUE_STATUSES)[number];
  eventDescription?: string | null;
  /** Staff confirm the customer agreed to be contacted (the table requires consent). */
  consentToContact: true;
  source: Exclude<LeadSource, "WEBSITE">;
  sourceDetail?: string | null;
  priority?: EnquiryPriority;
  assigneeId?: string | null;
}

export interface ConvertInput {
  title?: string;
  customerId?: string;
  customer?: CustomerFieldsInput;
  allowDuplicate?: boolean;
  assigneeId?: string | null;
}

const INCLUDE = { crm: true } as const;
type EnquiryRow = Prisma.EventEnquiryGetPayload<{ include: typeof INCLUDE }>;

const refOf = (row: EnquiryRow): ResourceRef => ({
  assigneeId: row.crm?.assigneeId ?? null,
  ownerId: row.crm?.createdById ?? null,
});

function newReference(): string {
  return `LPE-${new Date().getUTCFullYear()}-${randomBytes(5).toString("hex").toUpperCase()}`;
}

function summary(row: EnquiryRow, names: Map<string, string>) {
  const assigneeId = row.crm?.assigneeId ?? null;
  return {
    id: row.id,
    reference: row.enquiryReference,
    customerName: row.customerName,
    companyName: row.companyName,
    serviceCategory: row.serviceCategory,
    eventType: row.eventType,
    eventDate: row.eventDate,
    eventCity: row.eventCity,
    expectedGuests: row.expectedGuests,
    estimatedBudget: row.estimatedBudget,
    status: row.status as EnquiryStatus,
    priority: row.priority as EnquiryPriority,
    source: (row.crm?.source ?? "WEBSITE") as LeadSource,
    assignee: assigneeId ? { id: assigneeId, fullName: names.get(assigneeId) ?? null } : null,
    leadId: row.crm?.leadId ?? null,
    createdAt: row.createdAt,
    /** The CRM triage version (1 until the CRM first writes). Send it back with triage changes. */
    version: row.crm?.version ?? 1,
  };
}

/**
 * Enquiries (Phase 6, D24: the website's `event_enquiries` are the intake). The website's public form
 * and legacy /admin keep working unchanged: this module adds CRM triage in `enquiry_crm`, records
 * staff-taken enquiries in the same table (satisfying all of its constraints), writes the legacy
 * `enquiry_activity` trail for every status change, and mirrors a converted lead's stage back onto the
 * enquiry's status. Scope: ASSIGNED_LEAD = assigned to me.
 */
@Injectable()
export class EnquiriesService implements OnModuleInit {
  private readonly prisma: PrismaService;
  private readonly authz: AuthzService;
  private readonly audit: AuditService;
  private readonly staff: StaffAccountsService;
  private readonly leads: LeadsService;
  private readonly records: CrmRecordsService;
  private readonly subjects: CrmSubjects;

  constructor(
    prisma: PrismaService,
    authz: AuthzService,
    audit: AuditService,
    staff: StaffAccountsService,
    leads: LeadsService,
    records: CrmRecordsService,
    subjects: CrmSubjects,
  ) {
    this.prisma = prisma;
    this.authz = authz;
    this.audit = audit;
    this.staff = staff;
    this.leads = leads;
    this.records = records;
    this.subjects = subjects;
  }

  onModuleInit(): void {
    const label = (row: EnquiryRow) => `${row.enquiryReference} · ${row.customerName}`;
    this.subjects.register("enquiry", {
      readKey: "enquiries.read",
      writeKey: "enquiries.manage",
      read: async (db, principal, id) => ({
        label: label(await this.loadScoped(db, principal, id, "enquiries.read")),
      }),
      write: async (db, principal, id) => ({
        label: label(await this.loadScoped(db, principal, id, "enquiries.manage")),
      }),
    });
    this.subjects.onLeadStageChanged(async (tx, change) => {
      if (!change.enquiryId) return;
      const actor = await this.staff.findById(change.actorId, tx);
      await this.mirrorStatus(tx, change.enquiryId, LEAD_TO_ENQUIRY[change.to], actor?.email ?? "staff");
    });
  }

  // ─── Scope ──────────────────────────────────────────────────────────────────────────────────────

  private whereFor(principal: Principal, permission: string): Prisma.EventEnquiryWhereInput {
    return scopeWhere<Prisma.EventEnquiryWhereInput>(
      recordScope(this.authz.scopeFilter(principal, permission)),
      principal,
      {
        assigned: (staffId) => ({ crm: { is: { assigneeId: staffId } } }),
        owned: (staffId) => ({ crm: { is: { createdById: staffId } } }),
        none: { id: { in: [] } },
      },
    );
  }

  private async loadScoped(
    db: Db,
    principal: Principal,
    id: string,
    permission: string,
  ): Promise<EnquiryRow> {
    const row = await db.eventEnquiry.findUnique({ where: { id }, include: INCLUDE });
    if (!row) throw new ApiException(ErrorCode.NOT_FOUND);
    this.authz.assertScope(principal, "enquiries.read", refOf(row));
    if (permission !== "enquiries.read") this.authz.assertScope(principal, permission, refOf(row));
    return row;
  }

  // ─── Reading ────────────────────────────────────────────────────────────────────────────────────

  private listWhere(principal: Principal, query: Omit<EnquiryListQuery, "page" | "pageSize">) {
    const source: Prisma.EventEnquiryWhereInput = !query.source
      ? {}
      : query.source === "WEBSITE"
        ? { OR: [{ crm: { is: null } }, { crm: { is: { source: "WEBSITE" } } }] }
        : { crm: { is: { source: query.source } } };
    const assignee: Prisma.EventEnquiryWhereInput =
      query.assignee === "me"
        ? { crm: { is: { assigneeId: principal.id } } }
        : query.assignee === "unassigned"
          ? { OR: [{ crm: { is: null } }, { crm: { is: { assigneeId: null } } }] }
          : query.assignee
            ? { crm: { is: { assigneeId: query.assignee } } }
            : {};
    const phone = query.q ? normalisePhone(query.q) : null;
    return {
      AND: [
        this.whereFor(principal, "enquiries.read"),
        query.status ? { status: { in: query.status } } : {},
        query.priority ? { priority: { in: query.priority } } : {},
        query.serviceCategory ? { serviceCategory: query.serviceCategory } : {},
        query.createdFrom ? { createdAt: { gte: query.createdFrom } } : {},
        query.createdTo ? { createdAt: { lt: query.createdTo } } : {},
        source,
        assignee,
        query.q
          ? {
              OR: [
                { customerName: { contains: query.q, mode: "insensitive" as const } },
                { companyName: { contains: query.q, mode: "insensitive" as const } },
                { customerEmail: { contains: query.q.toLowerCase(), mode: "insensitive" as const } },
                { customerPhone: { contains: phone ?? query.q } },
                { enquiryReference: { contains: query.q.toUpperCase() } },
                { eventCity: { contains: query.q, mode: "insensitive" as const } },
              ],
            }
          : {},
      ],
    } satisfies Prisma.EventEnquiryWhereInput;
  }

  async list(principal: Principal, query: EnquiryListQuery) {
    const where = this.listWhere(principal, query);
    const [rows, total] = await Promise.all([
      this.prisma.client.eventEnquiry.findMany({
        where,
        include: INCLUDE,
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        ...pageWindow(query),
      }),
      this.prisma.client.eventEnquiry.count({ where }),
    ]);
    const names = await this.staff.namesOf(rows.map((row) => row.crm?.assigneeId));
    return { items: rows.map((row) => summary(row, names)), total };
  }

  /** Counts for the enquiry dashboard, all within the caller's scope. */
  async dashboard(principal: Principal) {
    const scope = this.whereFor(principal, "enquiries.read");
    const db = this.prisma.client;
    const weekAgo = new Date(Date.now() - 7 * 86_400_000);
    const open: EnquiryStatus[] = ["NEW", "CONTACTED", "QUALIFIED", "PROPOSAL_SENT", "NEGOTIATION"];
    const [byStatus, websiteSourced, bySourceCrm, unassigned, newThisWeek, urgentOpen, scopedIds] =
      await Promise.all([
        db.eventEnquiry.groupBy({ by: ["status"], where: scope, _count: { _all: true } }),
        db.eventEnquiry.count({
          where: { AND: [scope, { OR: [{ crm: { is: null } }, { crm: { is: { source: "WEBSITE" } } }] }] },
        }),
        db.enquiryCrm.groupBy({
          by: ["source"],
          where: { source: { not: "WEBSITE" }, enquiry: scope },
          _count: { _all: true },
        }),
        db.eventEnquiry.count({
          where: {
            AND: [
              scope,
              { status: { in: open } },
              { OR: [{ crm: { is: null } }, { crm: { is: { assigneeId: null } } }] },
            ],
          },
        }),
        db.eventEnquiry.count({ where: { AND: [scope, { createdAt: { gte: weekAgo } }] } }),
        db.eventEnquiry.count({ where: { AND: [scope, { status: { in: open } }, { priority: "URGENT" }] } }),
        this.authz.scopeFilter(principal, "enquiries.read").allow.global
          ? Promise.resolve(undefined)
          : db.eventEnquiry
              .findMany({ where: scope, select: { id: true }, take: 5_000 })
              .then((rows) => rows.map((row) => row.id)),
      ]);
    const followUps = await this.records.openCounts("enquiry", scopedIds);
    const bySource: Record<string, number> = Object.fromEntries(LEAD_SOURCES.map((source) => [source, 0]));
    bySource.WEBSITE = websiteSourced;
    for (const entry of bySourceCrm) bySource[entry.source] = entry._count._all;
    return {
      byStatus: Object.fromEntries(byStatus.map((entry) => [entry.status, entry._count._all])),
      bySource,
      unassignedOpen: unassigned,
      newThisWeek,
      urgentOpen,
      followUps,
    };
  }

  async detail(principal: Principal, id: string) {
    const row = await this.loadScoped(this.prisma.client, principal, id, "enquiries.read");
    const names = await this.staff.namesOf([row.crm?.assigneeId, row.crm?.createdById]);
    const converted = Boolean(row.crm?.leadId);
    return {
      ...summary(row, names),
      customerEmail: row.customerEmail,
      customerPhone: row.customerPhone,
      preferredContactMethod: row.preferredContactMethod,
      dateFlexible: row.dateFlexible,
      eventLocation: row.eventLocation,
      venueStatus: row.venueStatus,
      eventDescription: row.eventDescription,
      consentToContact: row.consentToContact,
      /** Written by the legacy website admin; shown read-only (new notes go to the CRM's notes). */
      legacyInternalNotes: row.internalNotes,
      sourceDetail: row.crm?.sourceDetail ?? null,
      assignedAt: row.crm?.assignedAt ?? null,
      closedReason: row.crm?.closedReason ?? null,
      createdBy: row.crm?.createdById
        ? { id: row.crm.createdById, fullName: names.get(row.crm.createdById) ?? null }
        : null,
      updatedAt: row.updatedAt,
      /** Manual status moves allowed now (after conversion, the lead drives the status; only archiving remains). */
      allowedStatuses: converted
        ? ENQUIRY_TRANSITIONS[row.status as EnquiryStatus].filter((status) => status === "ARCHIVED")
        : ENQUIRY_TRANSITIONS[row.status as EnquiryStatus],
      convertible: !converted && CONVERTIBLE.includes(row.status as EnquiryStatus),
    };
  }

  /** The enquiry's history: the CRM audit trail and the website's legacy status trail. */
  async activity(principal: Principal, id: string) {
    await this.loadScoped(this.prisma.client, principal, id, "enquiries.read");
    const [audit, legacy] = await Promise.all([
      this.audit.listForTarget("enquiry", id),
      this.prisma.client.enquiryActivity.findMany({
        where: { enquiryId: id },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 200,
      }),
    ]);
    return {
      audit: await this.staff.withActorNames(audit),
      statusTrail: legacy.map((entry) => ({
        id: entry.id,
        previousStatus: entry.previousStatus,
        newStatus: entry.newStatus,
        changedBy: entry.changedBy,
        createdAt: entry.createdAt,
      })),
    };
  }

  // ─── Writing ────────────────────────────────────────────────────────────────────────────────────

  /** Locks the enquiry row (as the legacy admin's PATCH does), so status changes never interleave. */
  private async lockEnquiry(tx: PrismaTx, id: string): Promise<void> {
    await tx.$queryRaw`SELECT id FROM event_enquiries WHERE id = ${id}::uuid FOR UPDATE`;
  }

  /** The CRM row, created on first write. Its version is compared and bumped by every triage change. */
  private async bumpCrm(
    tx: PrismaTx,
    enquiryId: string,
    version: number,
    data: Prisma.EnquiryCrmUncheckedUpdateManyInput,
  ): Promise<void> {
    await tx.enquiryCrm.upsert({ where: { enquiryId }, create: { enquiryId }, update: {} });
    const { count } = await tx.enquiryCrm.updateMany({
      where: { enquiryId, version },
      data: { ...data, version: { increment: 1 } },
    });
    if (count === 0) throw staleVersion();
  }

  private async actorEmail(tx: PrismaTx, principal: Principal): Promise<string> {
    return (await this.staff.findById(principal.id, tx))?.email ?? "staff";
  }

  /** Sets the website status and writes the legacy activity row (changed_by = the staff e-mail). */
  private async writeStatus(tx: PrismaTx, id: string, from: string, to: EnquiryStatus, changedBy: string) {
    await tx.eventEnquiry.update({ where: { id }, data: { status: to, updatedAt: new Date() } });
    await tx.enquiryActivity.create({
      data: { enquiryId: id, previousStatus: from, newStatus: to, changedBy: changedBy.slice(0, 320) },
    });
  }

  /** Lead stage hook: mirrors the lead onto the enquiry (the lead is authoritative after conversion). */
  private async mirrorStatus(tx: PrismaTx, id: string, to: EnquiryStatus, changedBy: string): Promise<void> {
    await this.lockEnquiry(tx, id);
    const row = await tx.eventEnquiry.findUnique({ where: { id }, select: { status: true } });
    if (!row || row.status === to || row.status === "ARCHIVED") return;
    await this.writeStatus(tx, id, row.status, to, changedBy);
  }

  async create(principal: Principal, context: RequestContext, input: StaffEnquiryInput) {
    const phone = normalisePhone(input.customerPhone);
    if (!phone)
      throw invalidFields({ customerPhone: "Enter the phone with its country code, e.g. +919876543210." });
    // Without assign rights the enquiry is assigned to its creator, so they keep seeing it.
    const canAssign = this.authz.decide(principal, "enquiries.assign").allowed;
    const assigneeId = input.assigneeId === undefined || !canAssign ? principal.id : input.assigneeId;
    if (assigneeId && !(await this.staff.allActive([assigneeId]))) {
      throw invalidFields({ assigneeId: "Choose an active staff member." });
    }
    let id: string | undefined;
    for (let attempt = 0; attempt < 3 && !id; attempt += 1) {
      try {
        id = await this.prisma.client.$transaction(async (tx) => {
          const created = await tx.eventEnquiry.create({
            data: {
              enquiryReference: newReference(),
              // The website hashes the client's idempotency key; staff entries get a random one.
              idempotencyKeyHash: createHash("sha256").update(`staff:${randomUUID()}`).digest("hex"),
              customerName: input.customerName,
              customerEmail: input.customerEmail.trim().toLowerCase(),
              customerPhone: phone,
              preferredContactMethod: input.preferredContactMethod,
              companyName: input.companyName ?? null,
              serviceCategory: input.serviceCategory,
              eventType: input.eventType,
              eventDate: input.eventDate ?? null,
              dateFlexible: input.dateFlexible ?? false,
              eventCity: input.eventCity,
              eventLocation: input.eventLocation ?? null,
              expectedGuests: input.expectedGuests ?? null,
              estimatedBudget: input.estimatedBudget ?? null,
              venueStatus: input.venueStatus,
              eventDescription: input.eventDescription ?? null,
              consentToContact: true,
              priority: input.priority ?? "MEDIUM",
              crm: {
                create: {
                  source: input.source,
                  sourceDetail: input.sourceDetail ?? null,
                  assigneeId,
                  assignedAt: assigneeId ? new Date() : null,
                  createdById: principal.id,
                },
              },
            },
          });
          await this.audit.record(
            context,
            {
              action: "enquiry.created",
              targetType: "enquiry",
              targetId: created.id,
              permissionKey: "enquiries.manage",
              after: {
                reference: created.enquiryReference,
                source: input.source,
                serviceCategory: created.serviceCategory,
                eventType: created.eventType,
                priority: created.priority,
                assigneeId,
              },
            },
            tx,
          );
          return created.id;
        });
      } catch (error) {
        // A reference collision (40 random bits) is retried with a new reference.
        if (!isUniqueViolation(error) || attempt === 2) throw error;
      }
    }
    return this.detail(principal, id!);
  }

  /** Triage fields: priority (the website's column), source and source detail (CRM). */
  async triage(
    principal: Principal,
    context: RequestContext,
    id: string,
    input: { priority?: EnquiryPriority; source?: LeadSource; sourceDetail?: string | null; version: number },
  ) {
    await this.prisma.client.$transaction(async (tx) => {
      await this.lockEnquiry(tx, id);
      const before = await this.loadScoped(tx, principal, id, "enquiries.manage");
      await this.bumpCrm(tx, id, input.version, {
        ...(input.source ? { source: input.source } : {}),
        ...(input.sourceDetail !== undefined ? { sourceDetail: input.sourceDetail } : {}),
      });
      if (input.priority && input.priority !== before.priority) {
        await tx.eventEnquiry.update({
          where: { id },
          data: { priority: input.priority, updatedAt: new Date() },
        });
      }
      await this.audit.record(
        context,
        {
          action: "enquiry.triaged",
          targetType: "enquiry",
          targetId: id,
          permissionKey: "enquiries.manage",
          before: {
            priority: before.priority,
            source: before.crm?.source ?? "WEBSITE",
            sourceDetail: before.crm?.sourceDetail ?? null,
          },
          after: {
            priority: input.priority ?? before.priority,
            source: input.source ?? before.crm?.source ?? "WEBSITE",
            sourceDetail:
              input.sourceDetail === undefined ? (before.crm?.sourceDetail ?? null) : input.sourceDetail,
          },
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
    input: { assigneeId: string | null; version: number },
  ) {
    await this.prisma.client.$transaction(async (tx) => {
      const before = await this.loadScoped(tx, principal, id, "enquiries.read");
      this.authz.assertScope(principal, "enquiries.assign", refOf(before));
      if (input.assigneeId && !(await this.staff.allActive([input.assigneeId], tx))) {
        throw invalidFields({ assigneeId: "Choose an active staff member." });
      }
      await this.bumpCrm(tx, id, input.version, {
        assigneeId: input.assigneeId,
        assignedAt: input.assigneeId ? new Date() : null,
      });
      await this.audit.record(
        context,
        {
          action: "enquiry.assigned",
          targetType: "enquiry",
          targetId: id,
          permissionKey: "enquiries.assign",
          before: { assigneeId: before.crm?.assigneeId ?? null },
          after: { assigneeId: input.assigneeId },
        },
        tx,
      );
    });
    return this.detail(principal, id);
  }

  /**
   * A manual status move. `fromStatus` is the status the caller saw: if the enquiry moved since (in this
   * admin or the legacy one), the change is refused with 409 STALE_VERSION.
   */
  async setStatus(
    principal: Principal,
    context: RequestContext,
    id: string,
    input: { status: EnquiryStatus; fromStatus: EnquiryStatus; reason?: string | null },
  ) {
    await this.prisma.client.$transaction(async (tx) => {
      await this.lockEnquiry(tx, id);
      const before = await this.loadScoped(tx, principal, id, "enquiries.manage");
      const from = before.status as EnquiryStatus;
      if (from !== input.fromStatus) throw staleVersion();
      if (before.crm?.leadId && input.status !== "ARCHIVED") {
        throw new ApiException(ErrorCode.INVALID_TRANSITION, {
          message: "This enquiry became a lead; its status follows the lead. Move the lead instead.",
          details: [{ path: "status", message: "converted enquiry", code: "FOLLOWS_LEAD" }],
        });
      }
      if (!ENQUIRY_TRANSITIONS[from].includes(input.status))
        throw invalidTransition(from, `moving to ${input.status}`);
      const reason = input.reason?.trim() || null;
      if (input.status === "LOST" && !reason)
        throw invalidFields({ reason: "Say why the enquiry was lost." });
      await this.writeStatus(tx, id, from, input.status, await this.actorEmail(tx, principal));
      if (input.status === "LOST" || input.status === "ARCHIVED" || from === "LOST") {
        // Reopening clears the reason; archiving without one keeps the earlier (lost) reason.
        const closedReason = input.status === "NEW" ? null : (reason ?? before.crm?.closedReason ?? null);
        await tx.enquiryCrm.upsert({
          where: { enquiryId: id },
          create: { enquiryId: id, closedReason },
          update: { closedReason, version: { increment: 1 } },
        });
      }
      await this.audit.record(
        context,
        {
          action: "enquiry.status_changed",
          targetType: "enquiry",
          targetId: id,
          permissionKey: "enquiries.manage",
          before: { status: from },
          after: { status: input.status },
          reason,
        },
        tx,
      );
    });
    return this.detail(principal, id);
  }

  /**
   * Converts an enquiry into a lead (needs enquiries.manage on it and leads.create). The customer is an
   * existing profile, or one made from the enquiry's contact details (duplicates refused unless
   * confirmed). The lead starts QUALIFIED; the enquiry moves to QUALIFIED if it was earlier.
   */
  async convert(
    principal: Principal,
    context: RequestContext,
    id: string,
    input: ConvertInput & { version: number },
  ) {
    let leadId = "";
    await this.prisma.client.$transaction(async (tx) => {
      await this.lockEnquiry(tx, id);
      const enquiry = await this.loadScoped(tx, principal, id, "enquiries.manage");
      if (enquiry.crm?.leadId) throw invalidTransition(enquiry.status, "converting again");
      if (!CONVERTIBLE.includes(enquiry.status as EnquiryStatus)) {
        throw invalidTransition(enquiry.status, "converting to a lead");
      }
      await this.bumpCrm(tx, id, input.version, {});
      const customer: CustomerFieldsInput | undefined = input.customerId
        ? undefined
        : (input.customer ?? {
            kind: enquiry.companyName ? "COMPANY" : "INDIVIDUAL",
            fullName: enquiry.customerName,
            companyName: enquiry.companyName,
            email: enquiry.customerEmail,
            phone: enquiry.customerPhone,
            city: enquiry.eventCity,
          });
      const lead = await this.leads.createIn(
        tx,
        principal,
        context,
        {
          title: input.title ?? `${enquiry.eventType} for ${enquiry.customerName}`.slice(0, 160),
          customerId: input.customerId,
          customer,
          allowDuplicate: input.allowDuplicate,
          assigneeId:
            input.assigneeId === undefined ? (enquiry.crm?.assigneeId ?? undefined) : input.assigneeId,
          source: (enquiry.crm?.source ?? "WEBSITE") as LeadSource,
          sourceDetail: enquiry.crm?.sourceDetail ?? `Enquiry ${enquiry.enquiryReference}`,
          eventType: enquiry.eventType,
          eventDate: enquiry.eventDate,
          city: enquiry.eventCity,
          guestCount: enquiry.expectedGuests,
        },
        { enquiryId: id, permissionKey: "leads.create", initialStage: "QUALIFIED" },
      );
      leadId = lead.id;
      await tx.enquiryCrm.update({ where: { enquiryId: id }, data: { leadId: lead.id } });
      if (enquiry.status !== "QUALIFIED") {
        await this.writeStatus(tx, id, enquiry.status, "QUALIFIED", await this.actorEmail(tx, principal));
      }
      await this.audit.record(
        context,
        {
          action: "enquiry.converted",
          targetType: "enquiry",
          targetId: id,
          permissionKey: "leads.create",
          before: { status: enquiry.status },
          after: { status: "QUALIFIED", leadId: lead.id, customerId: lead.customerId },
        },
        tx,
      );
    });
    return { enquiry: await this.detail(principal, id), leadId };
  }
}

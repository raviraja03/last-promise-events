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
  CUSTOMER_KINDS,
  INTERACTION_DIRECTIONS,
  INTERACTION_KINDS,
  normaliseEmail,
  normalisePhone,
  recordScope,
  scopeWhere,
} from "./crm-rules.js";
import { CrmSubjects, type Db } from "./crm-subjects.js";

export type CustomerKind = (typeof CUSTOMER_KINDS)[number];

export interface CustomerFields {
  kind?: CustomerKind;
  fullName: string;
  companyName?: string | null;
  email?: string | null;
  phone?: string | null;
  city?: string | null;
}

export interface CustomerListQuery extends PageQuery {
  q?: string;
  status?: ("ACTIVE" | "MERGED")[];
}

type CustomerRow = Prisma.CrmCustomerGetPayload<object>;

export function customerView(row: CustomerRow, names: Map<string, string> = new Map()) {
  return {
    id: row.id,
    kind: row.kind as CustomerKind,
    fullName: row.fullName,
    companyName: row.companyName,
    email: row.email,
    phone: row.phone,
    city: row.city,
    status: row.status as "ACTIVE" | "MERGED",
    mergedIntoId: row.mergedIntoId,
    owner: row.ownerId ? { id: row.ownerId, fullName: names.get(row.ownerId) ?? null } : null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    version: row.version,
  };
}

function snapshot(row: CustomerRow): Record<string, unknown> {
  return {
    kind: row.kind,
    fullName: row.fullName,
    companyName: row.companyName,
    email: row.email,
    phone: row.phone,
    city: row.city,
    status: row.status,
    ownerId: row.ownerId,
    version: row.version,
  };
}

/** Customer contact values as stored: e-mail lower-cased for matching, phone as E.164. */
function contactOf(input: { email?: string | null; phone?: string | null }) {
  const problems: Record<string, string> = {};
  const email = input.email ? input.email.trim() : null;
  let phone: string | null = null;
  if (input.phone) {
    phone = normalisePhone(input.phone);
    if (!phone) problems.phone = "Enter the phone with its country code, e.g. +919876543210.";
  }
  if (Object.keys(problems).length > 0) throw invalidFields(problems);
  return { email, emailNormalized: email ? normaliseEmail(email) : null, phone };
}

/**
 * Customer profiles (Phase 6, D24): people and companies, duplicate detection on normalised e-mail and
 * phone, interaction history and merging. Scope (ADR-007): OWNED_RECORD = I own the profile;
 * ASSIGNED_LEAD = the customer has a lead assigned to me. Out of scope reads as 404.
 */
@Injectable()
export class CustomersService implements OnModuleInit {
  private readonly prisma: PrismaService;
  private readonly authz: AuthzService;
  private readonly audit: AuditService;
  private readonly staff: StaffAccountsService;
  private readonly subjects: CrmSubjects;

  constructor(
    prisma: PrismaService,
    authz: AuthzService,
    audit: AuditService,
    staff: StaffAccountsService,
    subjects: CrmSubjects,
  ) {
    this.prisma = prisma;
    this.authz = authz;
    this.audit = audit;
    this.staff = staff;
    this.subjects = subjects;
  }

  onModuleInit(): void {
    this.subjects.register("customer", {
      readKey: "customers.read",
      writeKey: "customers.manage",
      read: async (db, principal, id) => ({
        label: (await this.loadScoped(db, principal, id, "customers.read")).fullName,
      }),
      write: async (db, principal, id) => ({
        label: (await this.loadScoped(db, principal, id, "customers.manage")).fullName,
      }),
    });
  }

  // ─── Scope ──────────────────────────────────────────────────────────────────────────────────────

  whereFor(principal: Principal, permission: string): Prisma.CrmCustomerWhereInput {
    return scopeWhere<Prisma.CrmCustomerWhereInput>(
      recordScope(this.authz.scopeFilter(principal, permission)),
      principal,
      {
        assigned: (staffId) => ({ leads: { some: { assigneeId: staffId } } }),
        owned: (staffId) => ({ ownerId: staffId }),
        none: { id: { in: [] } },
      },
    );
  }

  /** The customer as a scope resource: "assigned" when any of its leads is assigned to the caller. */
  private async refOf(db: Db, principal: Principal, row: CustomerRow): Promise<ResourceRef> {
    const mine = await db.crmLead.count({ where: { customerId: row.id, assigneeId: principal.id } });
    return { ownerId: row.ownerId, assigneeId: mine > 0 ? principal.id : null };
  }

  async loadScoped(db: Db, principal: Principal, id: string, permission: string): Promise<CustomerRow> {
    const row = await db.crmCustomer.findUnique({ where: { id } });
    if (!row) throw new ApiException(ErrorCode.NOT_FOUND);
    const ref = await this.refOf(db, principal, row);
    this.authz.assertScope(principal, "customers.read", ref);
    if (permission !== "customers.read") this.authz.assertScope(principal, permission, ref);
    return row;
  }

  /** True when the caller may read the customer (for showing linked records without a 404). */
  async canRead(db: Db, principal: Principal, row: CustomerRow): Promise<boolean> {
    return this.authz.decide(principal, "customers.read", await this.refOf(db, principal, row)).allowed;
  }

  // ─── Reading ────────────────────────────────────────────────────────────────────────────────────

  async list(principal: Principal, query: CustomerListQuery) {
    const q = query.q;
    const phone = q ? normalisePhone(q) : null;
    const where: Prisma.CrmCustomerWhereInput = {
      AND: [
        this.whereFor(principal, "customers.read"),
        { status: { in: query.status ?? ["ACTIVE"] } },
        q
          ? {
              OR: [
                { fullName: { contains: q, mode: "insensitive" } },
                { companyName: { contains: q, mode: "insensitive" } },
                { emailNormalized: { contains: q.toLowerCase() } },
                { phone: { contains: phone ?? q } },
                { city: { contains: q, mode: "insensitive" } },
              ],
            }
          : {},
      ],
    };
    const [rows, total] = await Promise.all([
      this.prisma.client.crmCustomer.findMany({
        where,
        include: { _count: { select: { leads: true } } },
        orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
        ...pageWindow(query),
      }),
      this.prisma.client.crmCustomer.count({ where }),
    ]);
    const names = await this.staff.namesOf(rows.map((row) => row.ownerId));
    return {
      items: rows.map((row) => ({ ...customerView(row, names), leadCount: row._count.leads })),
      total,
    };
  }

  async detail(principal: Principal, id: string) {
    const row = await this.loadScoped(this.prisma.client, principal, id, "customers.read");
    const leadDecision = this.authz.decide(principal, "leads.read");
    const [leads, interactions, hiddenLeads] = await Promise.all([
      leadDecision.allowed
        ? this.prisma.client.crmLead.findMany({
            where: { AND: [{ customerId: id }, this.leadWhere(principal)] },
            orderBy: [{ createdAt: "desc" }],
            take: 50,
          })
        : Promise.resolve([]),
      this.prisma.client.crmInteraction.findMany({
        where: { customerId: id },
        orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
        take: 100,
      }),
      this.prisma.client.crmLead.count({ where: { customerId: id } }),
    ]);
    const names = await this.staff.namesOf([
      row.ownerId,
      ...interactions.map((entry) => entry.staffId),
      ...leads.map((lead) => lead.assigneeId),
    ]);
    return {
      ...customerView(row, names),
      leads: leads.map((lead) => ({
        id: lead.id,
        title: lead.title,
        stage: lead.stage,
        eventDate: lead.eventDate,
        assignee: lead.assigneeId
          ? { id: lead.assigneeId, fullName: names.get(lead.assigneeId) ?? null }
          : null,
        createdAt: lead.createdAt,
      })),
      /** Leads of this customer the caller cannot see (so the list is not mistaken for all of them). */
      otherLeadCount: hiddenLeads - leads.length,
      interactions: interactions.map((entry) => ({
        id: entry.id,
        kind: entry.kind,
        direction: entry.direction,
        summary: entry.summary,
        occurredAt: entry.occurredAt,
        leadId: entry.leadId,
        staff: entry.staffId ? { id: entry.staffId, fullName: names.get(entry.staffId) ?? null } : null,
        createdAt: entry.createdAt,
      })),
    };
  }

  private leadWhere(principal: Principal): Prisma.CrmLeadWhereInput {
    return scopeWhere<Prisma.CrmLeadWhereInput>(
      recordScope(this.authz.scopeFilter(principal, "leads.read")),
      principal,
      {
        assigned: (staffId) => ({ assigneeId: staffId }),
        owned: (staffId) => ({ createdById: staffId }),
        none: { id: { in: [] } },
      },
    );
  }

  async activity(principal: Principal, id: string) {
    await this.loadScoped(this.prisma.client, principal, id, "customers.read");
    return { audit: await this.staff.withActorNames(await this.audit.listForTarget("customer", id)) };
  }

  // ─── Duplicates ─────────────────────────────────────────────────────────────────────────────────

  /**
   * ACTIVE customers sharing the normalised e-mail or phone. Matches outside the caller's scope are
   * counted, never shown (their contact details are not the caller's to see).
   */
  async findDuplicates(
    db: Db,
    principal: Principal,
    input: { email?: string | null; phone?: string | null; excludeId?: string },
  ) {
    const email = input.email ? normaliseEmail(input.email) : null;
    const phone = input.phone ? normalisePhone(input.phone) : null;
    const any: Prisma.CrmCustomerWhereInput[] = [];
    if (email) any.push({ emailNormalized: email });
    if (phone) any.push({ phone });
    if (any.length === 0) return { matches: [] as ReturnType<typeof customerView>[], hiddenCount: 0 };
    const where: Prisma.CrmCustomerWhereInput = {
      status: "ACTIVE",
      OR: any,
      ...(input.excludeId ? { id: { not: input.excludeId } } : {}),
    };
    const canRead = this.authz.decide(principal, "customers.read").allowed;
    const [visible, total] = await Promise.all([
      canRead
        ? db.crmCustomer.findMany({
            where: { AND: [where, this.whereFor(principal, "customers.read")] },
            orderBy: [{ createdAt: "asc" }],
            take: 20,
          })
        : Promise.resolve([]),
      db.crmCustomer.count({ where }),
    ]);
    return {
      matches: visible.map((row) => ({
        ...customerView(row),
        matchedOn: [
          ...(email && row.emailNormalized === email ? ["email"] : []),
          ...(phone && row.phone === phone ? ["phone"] : []),
        ],
      })),
      hiddenCount: total - visible.length,
    };
  }

  duplicates(principal: Principal, input: { email?: string; phone?: string; excludeId?: string }) {
    return this.findDuplicates(this.prisma.client, principal, input);
  }

  private async assertNoDuplicate(
    tx: PrismaTx,
    principal: Principal,
    input: { email?: string | null; phone?: string | null; excludeId?: string },
  ): Promise<void> {
    const found = await this.findDuplicates(tx, principal, input);
    if (found.matches.length === 0 && found.hiddenCount === 0) return;
    throw new ApiException(ErrorCode.CONFLICT, {
      message:
        "A customer with this e-mail or phone already exists. Link the existing profile, or confirm this is a different person.",
      details: [
        ...found.matches.map((match) => ({
          path: "customerId",
          message: match.id,
          code: "POSSIBLE_DUPLICATE",
        })),
        ...(found.hiddenCount > 0
          ? [
              {
                path: "customer",
                message: `${found.hiddenCount} matching profile(s) outside your access`,
                code: "POSSIBLE_DUPLICATE_HIDDEN",
              },
            ]
          : []),
      ],
    });
  }

  // ─── Writing ────────────────────────────────────────────────────────────────────────────────────

  private assertContactable(input: { email?: string | null; phone?: string | null }) {
    if (!input.email && !input.phone) {
      throw invalidFields({
        email: "Enter an e-mail or a phone number.",
        phone: "Enter an e-mail or a phone number.",
      });
    }
  }

  private assertCompany(kind: string, companyName: string | null | undefined) {
    if (kind === "COMPANY" && !companyName) throw invalidFields({ companyName: "Enter the company name." });
  }

  /**
   * Creates a customer inside the caller's transaction (also used when converting an enquiry). The
   * caller becomes the owner. Refuses a likely duplicate unless `allowDuplicate` is set.
   */
  async createIn(
    tx: PrismaTx,
    principal: Principal,
    context: RequestContext,
    input: CustomerFields,
    options: { allowDuplicate: boolean; permissionKey: string },
  ): Promise<CustomerRow> {
    this.assertContactable(input);
    const kind = input.kind ?? "INDIVIDUAL";
    this.assertCompany(kind, input.companyName);
    const contact = contactOf(input);
    if (!options.allowDuplicate) await this.assertNoDuplicate(tx, principal, contact);
    const row = await tx.crmCustomer.create({
      data: {
        kind,
        fullName: input.fullName,
        companyName: input.companyName ?? null,
        ...contact,
        city: input.city ?? null,
        ownerId: principal.id,
        createdById: principal.id,
      },
    });
    await this.audit.record(
      context,
      {
        action: "customer.created",
        targetType: "customer",
        targetId: row.id,
        permissionKey: options.permissionKey,
        after: snapshot(row),
        reason: options.allowDuplicate ? "Created despite a possible duplicate" : null,
      },
      tx,
    );
    return row;
  }

  async create(
    principal: Principal,
    context: RequestContext,
    input: CustomerFields & { allowDuplicate?: boolean },
  ) {
    const row = await this.prisma.client.$transaction((tx) =>
      this.createIn(tx, principal, context, input, {
        allowDuplicate: input.allowDuplicate ?? false,
        permissionKey: "customers.manage",
      }),
    );
    return this.detail(principal, row.id);
  }

  async update(
    principal: Principal,
    context: RequestContext,
    id: string,
    input: Partial<CustomerFields> & { version: number; allowDuplicate?: boolean },
  ) {
    await this.prisma.client.$transaction(async (tx) => {
      const before = await this.loadScoped(tx, principal, id, "customers.manage");
      if (before.status !== "ACTIVE") throw invalidTransition(before.status, "editing");
      const next = {
        kind: input.kind ?? before.kind,
        fullName: input.fullName ?? before.fullName,
        companyName: input.companyName === undefined ? before.companyName : input.companyName,
        email: input.email === undefined ? before.email : input.email,
        phone: input.phone === undefined ? before.phone : input.phone,
        city: input.city === undefined ? before.city : input.city,
      };
      this.assertContactable(next);
      this.assertCompany(next.kind, next.companyName);
      const contact = contactOf(next);
      const contactChanged =
        contact.emailNormalized !== before.emailNormalized || contact.phone !== before.phone;
      if (contactChanged && !input.allowDuplicate) {
        await this.assertNoDuplicate(tx, principal, { ...contact, excludeId: id });
      }
      const { count } = await tx.crmCustomer.updateMany({
        where: { id, version: input.version },
        data: {
          kind: next.kind,
          fullName: next.fullName,
          companyName: next.companyName,
          ...contact,
          city: next.city,
          version: { increment: 1 },
        },
      });
      if (count === 0) throw staleVersion();
      const after = await tx.crmCustomer.findUniqueOrThrow({ where: { id } });
      await this.audit.record(
        context,
        {
          action: "customer.updated",
          targetType: "customer",
          targetId: id,
          permissionKey: "customers.manage",
          before: snapshot(before),
          after: snapshot(after),
        },
        tx,
      );
    });
    return this.detail(principal, id);
  }

  async addInteraction(
    principal: Principal,
    context: RequestContext,
    customerId: string,
    input: {
      kind: (typeof INTERACTION_KINDS)[number];
      direction: (typeof INTERACTION_DIRECTIONS)[number];
      summary: string;
      occurredAt: Date;
      leadId?: string | null;
    },
  ) {
    if (input.occurredAt.getTime() > Date.now() + 5 * 60_000) {
      throw invalidFields({ occurredAt: "An interaction cannot be in the future." });
    }
    await this.prisma.client.$transaction(async (tx) => {
      const customer = await this.loadScoped(tx, principal, customerId, "customers.manage");
      if (customer.status !== "ACTIVE") throw invalidTransition(customer.status, "logging interactions");
      if (input.leadId) {
        const lead = await tx.crmLead.findUnique({
          where: { id: input.leadId },
          select: { customerId: true },
        });
        if (!lead || lead.customerId !== customerId) {
          throw invalidFields({ leadId: "Choose one of this customer's leads." });
        }
      }
      const created = await tx.crmInteraction.create({
        data: {
          customerId,
          leadId: input.leadId ?? null,
          kind: input.kind,
          direction: input.direction,
          summary: input.summary,
          occurredAt: input.occurredAt,
          staffId: principal.id,
        },
      });
      await this.audit.record(
        context,
        {
          action: "customer.interaction_logged",
          targetType: "customer",
          targetId: customerId,
          permissionKey: "customers.manage",
          after: {
            interactionId: created.id,
            kind: input.kind,
            direction: input.direction,
            leadId: input.leadId ?? null,
          },
        },
        tx,
      );
    });
    return this.detail(principal, customerId);
  }

  /**
   * Merges `duplicateId` into `id`: its leads, interactions and notes move to the surviving profile and
   * it is marked MERGED (kept, never deleted, so history and audit still resolve).
   */
  async merge(
    principal: Principal,
    context: RequestContext,
    id: string,
    input: { duplicateId: string; version: number; reason: string },
  ) {
    if (input.duplicateId === id) throw invalidFields({ duplicateId: "Choose a different customer." });
    await this.prisma.client.$transaction(async (tx) => {
      const keep = await this.loadScoped(tx, principal, id, "customers.manage");
      const drop = await this.loadScoped(tx, principal, input.duplicateId, "customers.manage");
      if (keep.status !== "ACTIVE") throw invalidTransition(keep.status, "merging");
      if (drop.status !== "ACTIVE") throw invalidFields({ duplicateId: "That profile is already merged." });
      const { count } = await tx.crmCustomer.updateMany({
        where: { id, version: input.version },
        data: {
          version: { increment: 1 },
          // Fill gaps in the surviving profile from the duplicate.
          ...(keep.email ? {} : { email: drop.email, emailNormalized: drop.emailNormalized }),
          ...(keep.phone ? {} : { phone: drop.phone }),
          ...(keep.city ? {} : { city: drop.city }),
          ...(keep.companyName ? {} : { companyName: drop.companyName }),
        },
      });
      if (count === 0) throw staleVersion();
      const leads = await tx.crmLead.updateMany({ where: { customerId: drop.id }, data: { customerId: id } });
      const interactions = await tx.crmInteraction.updateMany({
        where: { customerId: drop.id },
        data: { customerId: id },
      });
      const notes = await tx.crmNote.updateMany({
        where: { subjectType: "customer", subjectId: drop.id },
        data: { subjectId: id },
      });
      await tx.crmCustomer.update({
        where: { id: drop.id },
        data: { status: "MERGED", mergedIntoId: id, version: { increment: 1 } },
      });
      const moved = { leads: leads.count, interactions: interactions.count, notes: notes.count };
      for (const [targetId, action] of [
        [id, "customer.merged_in"],
        [drop.id, "customer.merged_away"],
      ] as const) {
        await this.audit.record(
          context,
          {
            action,
            targetType: "customer",
            targetId,
            permissionKey: "customers.manage",
            before: targetId === id ? snapshot(keep) : snapshot(drop),
            after: { survivorId: id, duplicateId: drop.id, moved },
            reason: input.reason,
          },
          tx,
        );
      }
    });
    return this.detail(principal, id);
  }
}

import { Injectable, type OnModuleInit } from "@nestjs/common";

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
import { Prisma, PrismaService, type PrismaTx } from "../../infrastructure/prisma/index.js";
import { AuditService } from "../audit/index.js";
import { CrmSubjects, type Db, LeadsService, recordScope, scopeWhere } from "../crm/index.js";
import { AuthzService, type ResourceRef } from "../rbac/index.js";
import { StaffAccountsService } from "../users/index.js";
import { assertProjectMove, assertRange, type ProjectStatus } from "./operations-rules.js";

export interface ProjectFields {
  name?: string;
  managerId?: string | null;
  startsAt?: Date | null;
  endsAt?: Date | null;
  venue?: string | null;
  city?: string | null;
  guestCount?: number | null;
  summary?: string | null;
}

export interface ProjectListQuery extends PageQuery {
  q?: string;
  status?: ProjectStatus[];
  startsFrom?: Date;
  startsTo?: Date;
  mine?: boolean;
}

const MEMBERS = { members: { orderBy: [{ addedAt: "asc" as const }] } };
export type ProjectRow = Prisma.EventProjectGetPayload<{ include: typeof MEMBERS }>;

export const ACTIVE_STATUSES: readonly ProjectStatus[] = ["PLANNING", "CONFIRMED", "IN_PROGRESS"];

function snapshot(row: Prisma.EventProjectGetPayload<object>): Record<string, unknown> {
  return {
    name: row.name,
    leadId: row.leadId,
    customerId: row.customerId,
    managerId: row.managerId,
    status: row.status,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    venue: row.venue,
    city: row.city,
    guestCount: row.guestCount,
    version: row.version,
  };
}

/**
 * Managed-event projects (Phase 6, D24): created from a won lead (one per lead), with a manager, a
 * team, and a forward-only lifecycle. Scope (ADR-007): OWNED_RECORD = I manage the project or am on
 * its team. Work inside a project (tasks, run sheet, budget, expenses, incidents) is in
 * ProjectWorkService and audited under the project.
 */
@Injectable()
export class ProjectsService implements OnModuleInit {
  private readonly prisma: PrismaService;
  private readonly authz: AuthzService;
  private readonly audit: AuditService;
  private readonly staff: StaffAccountsService;
  private readonly leads: LeadsService;
  private readonly subjects: CrmSubjects;

  constructor(
    prisma: PrismaService,
    authz: AuthzService,
    audit: AuditService,
    staff: StaffAccountsService,
    leads: LeadsService,
    subjects: CrmSubjects,
  ) {
    this.prisma = prisma;
    this.authz = authz;
    this.audit = audit;
    this.staff = staff;
    this.leads = leads;
    this.subjects = subjects;
  }

  onModuleInit(): void {
    this.subjects.register("project", {
      readKey: "operations.read",
      writeKey: "operations.manage",
      read: async (db, principal, id) => ({
        label: (await this.loadScoped(db, principal, id, "operations.read")).name,
      }),
      write: async (db, principal, id) => ({
        label: (await this.loadScoped(db, principal, id, "operations.manage")).name,
      }),
    });
  }

  // ─── Scope ──────────────────────────────────────────────────────────────────────────────────────

  /** "Owned by me" for a project: I manage it or I am on its team. */
  refOf(row: ProjectRow, principal: Principal): ResourceRef {
    const mine =
      row.managerId === principal.id || row.members.some((member) => member.staffId === principal.id);
    return { ownerId: mine ? principal.id : row.managerId };
  }

  whereFor(principal: Principal, permission: string): Prisma.EventProjectWhereInput {
    const mine = (staffId: string): Prisma.EventProjectWhereInput => ({
      OR: [{ managerId: staffId }, { members: { some: { staffId } } }],
    });
    return scopeWhere<Prisma.EventProjectWhereInput>(
      recordScope(this.authz.scopeFilter(principal, permission)),
      principal,
      { assigned: mine, owned: mine, none: { id: { in: [] } } },
    );
  }

  async loadScoped(db: Db, principal: Principal, id: string, permission: string): Promise<ProjectRow> {
    const row = await db.eventProject.findUnique({ where: { id }, include: MEMBERS });
    if (!row) throw new ApiException(ErrorCode.NOT_FOUND);
    this.authz.assertScope(principal, "operations.read", this.refOf(row, principal));
    if (permission !== "operations.read")
      this.authz.assertScope(principal, permission, this.refOf(row, principal));
    return row;
  }

  /** Bumps the project's version if it still matches (409 STALE_VERSION otherwise). */
  async bump(
    tx: PrismaTx,
    principal: Principal,
    id: string,
    version: number,
    data: Prisma.EventProjectUncheckedUpdateManyInput,
  ) {
    const { count } = await tx.eventProject.updateMany({
      where: { id, version },
      data: { ...data, version: { increment: 1 }, updatedById: principal.id },
    });
    if (count === 0) throw staleVersion();
    return tx.eventProject.findUniqueOrThrow({ where: { id }, include: MEMBERS });
  }

  async record(
    tx: PrismaTx,
    context: RequestContext,
    projectId: string,
    action: string,
    permissionKey: string,
    entry: { before?: unknown; after?: unknown; reason?: string | null },
  ): Promise<void> {
    await this.audit.record(
      context,
      {
        action,
        targetType: "project",
        targetId: projectId,
        permissionKey,
        ...entry,
        reason: entry.reason ?? null,
      },
      tx,
    );
  }

  /** Staff who can be given work on the project: its manager and team. */
  async assertOnTeam(row: ProjectRow, staffId: string, field: string): Promise<void> {
    if (row.managerId !== staffId && !row.members.some((member) => member.staffId === staffId)) {
      throw invalidFields({ [field]: "Add this person to the project team first." });
    }
  }

  // ─── Reading ────────────────────────────────────────────────────────────────────────────────────

  async list(principal: Principal, query: ProjectListQuery) {
    const where: Prisma.EventProjectWhereInput = {
      AND: [
        this.whereFor(principal, "operations.read"),
        query.status ? { status: { in: query.status } } : {},
        query.startsFrom ? { startsAt: { gte: query.startsFrom } } : {},
        query.startsTo ? { startsAt: { lt: query.startsTo } } : {},
        query.mine
          ? { OR: [{ managerId: principal.id }, { members: { some: { staffId: principal.id } } }] }
          : {},
        query.q
          ? {
              OR: [
                { name: { contains: query.q, mode: "insensitive" } },
                { venue: { contains: query.q, mode: "insensitive" } },
                { city: { contains: query.q, mode: "insensitive" } },
              ],
            }
          : {},
      ],
    };
    const [rows, total] = await Promise.all([
      this.prisma.client.eventProject.findMany({
        where,
        include: { _count: { select: { tasks: true, incidents: true } } },
        orderBy: [{ startsAt: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }],
        ...pageWindow(query),
      }),
      this.prisma.client.eventProject.count({ where }),
    ]);
    const names = await this.staff.namesOf(rows.map((row) => row.managerId));
    return {
      items: rows.map((row) => ({
        id: row.id,
        name: row.name,
        status: row.status as ProjectStatus,
        startsAt: row.startsAt,
        endsAt: row.endsAt,
        venue: row.venue,
        city: row.city,
        manager: row.managerId ? { id: row.managerId, fullName: names.get(row.managerId) ?? null } : null,
        taskCount: row._count.tasks,
        incidentCount: row._count.incidents,
        updatedAt: row.updatedAt,
      })),
      total,
    };
  }

  /** The operations dashboard, within the caller's scope. */
  async dashboard(principal: Principal) {
    const scope = this.whereFor(principal, "operations.read");
    const db = this.prisma.client;
    const now = new Date();
    const in30 = new Date(now.getTime() + 30 * 86_400_000);
    const [byStatus, upcoming, overdueTasks, openIncidents, budget, spend] = await Promise.all([
      db.eventProject.groupBy({ by: ["status"], where: scope, _count: { _all: true } }),
      db.eventProject.findMany({
        where: {
          AND: [scope, { status: { in: [...ACTIVE_STATUSES] } }, { startsAt: { gte: now, lt: in30 } }],
        },
        orderBy: [{ startsAt: "asc" }],
        take: 20,
        select: { id: true, name: true, status: true, startsAt: true, venue: true, city: true },
      }),
      db.projectTask.count({
        where: { project: scope, status: { in: ["TODO", "IN_PROGRESS", "BLOCKED"] }, dueAt: { lt: now } },
      }),
      db.projectIncident.groupBy({
        by: ["severity"],
        where: { project: scope, status: { in: ["OPEN", "INVESTIGATING"] } },
        _count: { _all: true },
      }),
      db.budgetLine.aggregate({
        where: { project: { AND: [scope, { status: { in: [...ACTIVE_STATUSES] } }] } },
        _sum: { estimateMinor: true },
      }),
      db.projectExpense.aggregate({
        where: { status: "RECORDED", project: { AND: [scope, { status: { in: [...ACTIVE_STATUSES] } }] } },
        _sum: { amountMinor: true },
      }),
    ]);
    return {
      byStatus: Object.fromEntries(byStatus.map((entry) => [entry.status, entry._count._all])),
      upcoming,
      overdueTasks,
      openIncidentsBySeverity: Object.fromEntries(
        openIncidents.map((entry) => [entry.severity, entry._count._all]),
      ),
      activeBudget: {
        estimateMinor: Number(budget._sum.estimateMinor ?? 0n),
        spentMinor: Number(spend._sum.amountMinor ?? 0n),
      },
    };
  }

  async detail(principal: Principal, id: string) {
    const row = await this.loadScoped(this.prisma.client, principal, id, "operations.read");
    const db = this.prisma.client;
    const [lead, tasks, runSheet, budgetLines, expenses, incidents] = await Promise.all([
      this.leads.wonLeadForProject(db, row.leadId).catch(() => null),
      db.projectTask.findMany({
        where: { projectId: id },
        orderBy: [{ status: "asc" }, { dueAt: { sort: "asc", nulls: "last" } }],
      }),
      db.runSheetItem.findMany({ where: { projectId: id }, orderBy: [{ startsAt: "asc" }, { id: "asc" }] }),
      db.budgetLine.findMany({
        where: { projectId: id },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      }),
      db.projectExpense.findMany({
        where: { projectId: id },
        orderBy: [{ incurredOn: "desc" }, { createdAt: "desc" }],
      }),
      db.projectIncident.findMany({ where: { projectId: id }, orderBy: [{ occurredAt: "desc" }] }),
    ]);
    const names = await this.staff.namesOf([
      row.managerId,
      ...row.members.map((member) => member.staffId),
      ...tasks.map((task) => task.assigneeId),
      ...runSheet.map((item) => item.ownerId),
      ...expenses.map((expense) => expense.recordedById),
      ...incidents.flatMap((incident) => [incident.reportedById, incident.assigneeId]),
    ]);
    const who = (staffId: string | null) =>
      staffId ? { id: staffId, fullName: names.get(staffId) ?? null } : null;
    const now = new Date();
    // Budget versus actual per category (void expenses excluded).
    const categories = new Map<string, { estimateMinor: number; spentMinor: number }>();
    for (const line of budgetLines) {
      const entry = categories.get(line.category) ?? { estimateMinor: 0, spentMinor: 0 };
      entry.estimateMinor += Number(line.estimateMinor);
      categories.set(line.category, entry);
    }
    for (const expense of expenses.filter((entry) => entry.status === "RECORDED")) {
      const entry = categories.get(expense.category) ?? { estimateMinor: 0, spentMinor: 0 };
      entry.spentMinor += Number(expense.amountMinor);
      categories.set(expense.category, entry);
    }
    const totals = [...categories.values()].reduce(
      (sum, entry) => ({
        estimateMinor: sum.estimateMinor + entry.estimateMinor,
        spentMinor: sum.spentMinor + entry.spentMinor,
      }),
      { estimateMinor: 0, spentMinor: 0 },
    );
    return {
      id: row.id,
      name: row.name,
      status: row.status as ProjectStatus,
      startsAt: row.startsAt,
      endsAt: row.endsAt,
      venue: row.venue,
      city: row.city,
      guestCount: row.guestCount,
      summary: row.summary,
      cancelledReason: row.cancelledReason,
      completedAt: row.completedAt,
      manager: who(row.managerId),
      lead: lead
        ? { id: lead.id, title: lead.title, customerName: lead.customerName, eventDate: lead.eventDate }
        : { id: row.leadId },
      customerId: row.customerId,
      requirements: lead?.requirements ?? [],
      team: row.members.map((member) => ({
        staff: who(member.staffId)!,
        role: member.role,
        addedAt: member.addedAt,
      })),
      tasks: tasks.map((task) => ({
        id: task.id,
        title: task.title,
        description: task.description,
        assignee: who(task.assigneeId),
        dueAt: task.dueAt,
        priority: task.priority,
        status: task.status,
        overdue: Boolean(
          task.dueAt && task.dueAt < now && ["TODO", "IN_PROGRESS", "BLOCKED"].includes(task.status),
        ),
        completedAt: task.completedAt,
        version: task.version,
      })),
      runSheet: runSheet.map((item) => ({
        id: item.id,
        kind: item.kind,
        startsAt: item.startsAt,
        endsAt: item.endsAt,
        title: item.title,
        location: item.location,
        owner: who(item.ownerId),
        notes: item.notes,
        done: item.done,
      })),
      budget: {
        lines: budgetLines.map((line) => ({
          id: line.id,
          category: line.category,
          description: line.description,
          estimateMinor: Number(line.estimateMinor),
        })),
        byCategory: [...categories.entries()].map(([category, entry]) => ({
          category,
          ...entry,
          varianceMinor: entry.estimateMinor - entry.spentMinor,
        })),
        totals: { ...totals, varianceMinor: totals.estimateMinor - totals.spentMinor },
      },
      expenses: expenses.map((expense) => ({
        id: expense.id,
        budgetLineId: expense.budgetLineId,
        category: expense.category,
        description: expense.description,
        amountMinor: Number(expense.amountMinor),
        incurredOn: expense.incurredOn,
        vendorName: expense.vendorName,
        invoiceRef: expense.invoiceRef,
        status: expense.status,
        voidReason: expense.voidReason,
        recordedBy: who(expense.recordedById),
        createdAt: expense.createdAt,
      })),
      incidents: incidents.map((incident) => ({
        id: incident.id,
        title: incident.title,
        description: incident.description,
        category: incident.category,
        severity: incident.severity,
        status: incident.status,
        occurredAt: incident.occurredAt,
        location: incident.location,
        reportedBy: who(incident.reportedById),
        assignee: who(incident.assigneeId),
        resolution: incident.resolution,
        resolvedAt: incident.resolvedAt,
        version: incident.version,
      })),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      version: row.version,
    };
  }

  async activity(principal: Principal, id: string) {
    await this.loadScoped(this.prisma.client, principal, id, "operations.read");
    return { audit: await this.staff.withActorNames(await this.audit.listForTarget("project", id)) };
  }

  /** Won leads that have no project yet (for "start a project"). */
  async startable() {
    const won = await this.leads.wonLeads();
    const taken = new Set(
      (
        await this.prisma.client.eventProject.findMany({
          where: { leadId: { in: won.map((lead) => lead.id) } },
          select: { leadId: true },
        })
      ).map((row) => row.leadId),
    );
    return won.filter((lead) => !taken.has(lead.id));
  }

  // ─── Writing ────────────────────────────────────────────────────────────────────────────────────

  /** A manager other than the caller needs operations.manage over others' projects (GLOBAL). */
  private async assertManager(tx: PrismaTx, principal: Principal, managerId: string): Promise<void> {
    if (
      managerId !== principal.id &&
      !this.authz.decide(principal, "operations.manage", { ownerId: managerId }).allowed
    ) {
      throw new ApiException(ErrorCode.FORBIDDEN, {
        message: "You can only make yourself the manager.",
        fields: { managerId: "You can only make yourself the manager." },
        details: [{ path: "managerId", message: "outside your scope", code: "OUT_OF_SCOPE" }],
      });
    }
    if (!(await this.staff.allActive([managerId], tx)))
      throw invalidFields({ managerId: "Choose an active staff member." });
  }

  async create(principal: Principal, context: RequestContext, input: ProjectFields & { leadId: string }) {
    assertRange("endsAt", input.startsAt, input.endsAt);
    let id = "";
    try {
      id = await this.prisma.client.$transaction(async (tx) => {
        const lead = await this.leads.wonLeadForProject(tx, input.leadId);
        const managerId = input.managerId ?? principal.id;
        await this.assertManager(tx, principal, managerId);
        const eventDay = lead.eventDate;
        const row = await tx.eventProject.create({
          data: {
            name: input.name ?? lead.title,
            leadId: lead.id,
            customerId: lead.customerId,
            managerId,
            startsAt: input.startsAt ?? eventDay ?? null,
            endsAt: input.endsAt ?? null,
            venue: input.venue ?? null,
            city: input.city ?? lead.city,
            guestCount: input.guestCount ?? lead.guestCount,
            summary: input.summary ?? null,
            createdById: principal.id,
            updatedById: principal.id,
          },
        });
        await this.record(tx, context, row.id, "project.created", "operations.manage", {
          after: snapshot(row),
        });
        return row.id;
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw alreadyExists("leadId", "This lead already has a project.");
      throw error;
    }
    return this.detail(principal, id);
  }

  async update(
    principal: Principal,
    context: RequestContext,
    id: string,
    input: ProjectFields & { version: number },
  ) {
    await this.prisma.client.$transaction(async (tx) => {
      const before = await this.loadScoped(tx, principal, id, "operations.manage");
      if (before.status === "COMPLETED" || before.status === "CANCELLED")
        throw invalidTransition(before.status, "editing");
      assertRange(
        "endsAt",
        input.startsAt === undefined ? before.startsAt : input.startsAt,
        input.endsAt === undefined ? before.endsAt : input.endsAt,
      );
      if (input.managerId && input.managerId !== before.managerId)
        await this.assertManager(tx, principal, input.managerId);
      const { version, ...fields } = input;
      const after = await this.bump(tx, principal, id, version, fields);
      await this.record(tx, context, id, "project.updated", "operations.manage", {
        before: snapshot(before),
        after: snapshot(after),
      });
    });
    return this.detail(principal, id);
  }

  async setStatus(
    principal: Principal,
    context: RequestContext,
    id: string,
    input: { status: ProjectStatus; reason?: string; version: number },
  ) {
    await this.prisma.client.$transaction(async (tx) => {
      const before = await this.loadScoped(tx, principal, id, "operations.manage");
      const reason = input.reason?.trim() || null;
      assertProjectMove(before.status as ProjectStatus, input.status, reason);
      await this.bump(tx, principal, id, input.version, {
        status: input.status,
        completedAt: input.status === "COMPLETED" ? new Date() : null,
        cancelledReason: input.status === "CANCELLED" ? reason : null,
      });
      await this.record(tx, context, id, "project.status_changed", "operations.manage", {
        before: { status: before.status },
        after: { status: input.status },
        reason,
      });
    });
    return this.detail(principal, id);
  }

  async addMember(
    principal: Principal,
    context: RequestContext,
    id: string,
    input: { staffId: string; role?: string | null },
  ) {
    await this.prisma.client.$transaction(async (tx) => {
      const project = await this.loadScoped(tx, principal, id, "operations.manage");
      if (project.status === "COMPLETED" || project.status === "CANCELLED")
        throw invalidTransition(project.status, "changing the team");
      if (!(await this.staff.allActive([input.staffId], tx)))
        throw invalidFields({ staffId: "Choose an active staff member." });
      if (project.members.some((member) => member.staffId === input.staffId)) {
        throw alreadyExists("staffId", "This person is already on the team.");
      }
      await tx.projectMember.create({
        data: { projectId: id, staffId: input.staffId, role: input.role ?? null },
      });
      await this.record(tx, context, id, "project.member_added", "operations.manage", {
        after: { staffId: input.staffId, role: input.role ?? null },
      });
    });
    return this.detail(principal, id);
  }

  async removeMember(principal: Principal, context: RequestContext, id: string, staffId: string) {
    await this.prisma.client.$transaction(async (tx) => {
      const project = await this.loadScoped(tx, principal, id, "operations.manage");
      const member = project.members.find((entry) => entry.staffId === staffId);
      if (!member) throw new ApiException(ErrorCode.NOT_FOUND);
      const openWork = await tx.projectTask.count({
        where: { projectId: id, assigneeId: staffId, status: { in: ["TODO", "IN_PROGRESS", "BLOCKED"] } },
      });
      if (openWork > 0) {
        throw invalidFields({ staffId: `Reassign this person's ${openWork} open task(s) first.` });
      }
      await tx.projectMember.delete({ where: { id: member.id } });
      await this.record(tx, context, id, "project.member_removed", "operations.manage", {
        before: { staffId, role: member.role },
      });
    });
    return this.detail(principal, id);
  }
}

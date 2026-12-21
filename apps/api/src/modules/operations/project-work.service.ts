import { Injectable } from "@nestjs/common";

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
import type { RequirementCategory } from "../crm/index.js";
import { AuthzService } from "../rbac/index.js";
import { StaffAccountsService } from "../users/index.js";
import {
  assertIncidentMove,
  assertRange,
  type INCIDENT_CATEGORIES,
  type INCIDENT_SEVERITIES,
  type IncidentStatus,
  type RUN_SHEET_KINDS,
  type TASK_PRIORITIES,
  type TaskStatus,
} from "./operations-rules.js";
import { type ProjectRow, ProjectsService } from "./projects.service.js";

export interface TaskInput {
  title: string;
  description?: string | null;
  assigneeId?: string | null;
  dueAt?: Date | null;
  priority?: (typeof TASK_PRIORITIES)[number];
}

export interface RunSheetInput {
  kind: (typeof RUN_SHEET_KINDS)[number];
  startsAt: Date;
  endsAt?: Date | null;
  title: string;
  location?: string | null;
  ownerId?: string | null;
  notes?: string | null;
  done?: boolean;
}

export interface IncidentInput {
  title: string;
  description: string;
  category: (typeof INCIDENT_CATEGORIES)[number];
  severity: (typeof INCIDENT_SEVERITIES)[number];
  occurredAt: Date;
  location?: string | null;
}

const OPEN_TASK: TaskStatus[] = ["TODO", "IN_PROGRESS", "BLOCKED"];

/** Today's date in India: expenses cannot be dated after it. */
function todayInIndia(now = new Date()): Date {
  const local = new Date(now.getTime() + 330 * 60_000);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()));
}

/**
 * Work inside a project (Phase 6, D24): tasks, the run sheet and operational schedule, budget lines,
 * expense records and incidents. Every change is checked against the project (operations.manage, or
 * operations.incidents.report for reporting; a task's assignee may move their own task with
 * operations.read) and audited under the project. Expenses are records only: no approval or payment.
 */
@Injectable()
export class ProjectWorkService {
  private readonly prisma: PrismaService;
  private readonly authz: AuthzService;
  private readonly staff: StaffAccountsService;
  private readonly projects: ProjectsService;

  constructor(
    prisma: PrismaService,
    authz: AuthzService,
    staff: StaffAccountsService,
    projects: ProjectsService,
  ) {
    this.prisma = prisma;
    this.authz = authz;
    this.staff = staff;
    this.projects = projects;
  }

  /** Runs a change on a project that is still being worked (not cancelled; completed only where allowed). */
  private async change(
    principal: Principal,
    projectId: string,
    permission: string,
    options: { allowCompleted: boolean },
    run: (tx: PrismaTx, project: ProjectRow) => Promise<void>,
  ) {
    await this.prisma.client.$transaction(async (tx) => {
      const project = await this.projects.loadScoped(tx, principal, projectId, permission);
      if (project.status === "CANCELLED" || (project.status === "COMPLETED" && !options.allowCompleted)) {
        throw invalidTransition(project.status, "changing project work");
      }
      await run(tx, project);
    });
    return this.projects.detail(principal, projectId);
  }

  // ─── Tasks ──────────────────────────────────────────────────────────────────────────────────────

  /** Task management across projects: tasks in projects the caller can see (or assigned to them). */
  async tasks(
    principal: Principal,
    query: PageQuery & { assignee?: string; status?: TaskStatus[]; projectId?: string; overdue?: boolean },
  ) {
    const now = new Date();
    const where: Prisma.ProjectTaskWhereInput = {
      AND: [
        { project: this.projects.whereFor(principal, "operations.read") },
        query.assignee === "me"
          ? { assigneeId: principal.id }
          : query.assignee
            ? { assigneeId: query.assignee }
            : {},
        query.status ? { status: { in: query.status } } : {},
        query.projectId ? { projectId: query.projectId } : {},
        query.overdue ? { status: { in: OPEN_TASK }, dueAt: { lt: now } } : {},
      ],
    };
    const [rows, total] = await Promise.all([
      this.prisma.client.projectTask.findMany({
        where,
        include: { project: { select: { id: true, name: true, status: true } } },
        orderBy: [{ dueAt: { sort: "asc", nulls: "last" } }, { id: "asc" }],
        ...pageWindow(query),
      }),
      this.prisma.client.projectTask.count({ where }),
    ]);
    const names = await this.staff.namesOf(rows.map((row) => row.assigneeId));
    return {
      items: rows.map((row) => ({
        id: row.id,
        title: row.title,
        status: row.status as TaskStatus,
        priority: row.priority,
        dueAt: row.dueAt,
        overdue: Boolean(row.dueAt && row.dueAt < now && OPEN_TASK.includes(row.status as TaskStatus)),
        assignee: row.assigneeId ? { id: row.assigneeId, fullName: names.get(row.assigneeId) ?? null } : null,
        project: row.project,
        version: row.version,
      })),
      total,
    };
  }

  addTask(principal: Principal, context: RequestContext, projectId: string, input: TaskInput) {
    return this.change(
      principal,
      projectId,
      "operations.manage",
      { allowCompleted: false },
      async (tx, project) => {
        if (input.assigneeId) await this.projects.assertOnTeam(project, input.assigneeId, "assigneeId");
        const task = await tx.projectTask.create({
          data: {
            projectId,
            title: input.title,
            description: input.description ?? null,
            assigneeId: input.assigneeId ?? null,
            dueAt: input.dueAt ?? null,
            priority: input.priority ?? "MEDIUM",
            createdById: principal.id,
          },
        });
        await this.projects.record(tx, context, projectId, "project.task_added", "operations.manage", {
          after: {
            taskId: task.id,
            title: task.title,
            assigneeId: task.assigneeId,
            dueAt: task.dueAt,
            priority: task.priority,
          },
        });
      },
    );
  }

  updateTask(
    principal: Principal,
    context: RequestContext,
    projectId: string,
    taskId: string,
    input: Partial<TaskInput> & { version: number },
  ) {
    return this.change(
      principal,
      projectId,
      "operations.manage",
      { allowCompleted: false },
      async (tx, project) => {
        const before = await this.task(tx, projectId, taskId);
        if (input.assigneeId) await this.projects.assertOnTeam(project, input.assigneeId, "assigneeId");
        const { version, ...fields } = input;
        const after = await this.bumpTask(tx, taskId, version, fields);
        await this.projects.record(tx, context, projectId, "project.task_updated", "operations.manage", {
          before: {
            taskId,
            title: before.title,
            assigneeId: before.assigneeId,
            dueAt: before.dueAt,
            priority: before.priority,
          },
          after: {
            taskId,
            title: after.title,
            assigneeId: after.assigneeId,
            dueAt: after.dueAt,
            priority: after.priority,
          },
        });
      },
    );
  }

  /** The task's assignee may move it with operations.read; anyone else needs operations.manage. */
  async setTaskStatus(
    principal: Principal,
    context: RequestContext,
    projectId: string,
    taskId: string,
    input: { status: TaskStatus; version: number },
  ) {
    const task = await this.task(this.prisma.client, projectId, taskId);
    const permission = task.assigneeId === principal.id ? "operations.read" : "operations.manage";
    if (permission === "operations.manage" && !this.authz.decide(principal, "operations.manage").allowed) {
      throw new ApiException(ErrorCode.FORBIDDEN, {
        message: "Only the task's assignee or a project manager can change its status.",
      });
    }
    return this.change(principal, projectId, permission, { allowCompleted: false }, async (tx) => {
      const before = await this.task(tx, projectId, taskId);
      if (before.status === input.status) throw invalidTransition(before.status, `moving to ${input.status}`);
      if (before.status === "CANCELLED") throw invalidTransition(before.status, "changing a cancelled task");
      await this.bumpTask(tx, taskId, input.version, {
        status: input.status,
        completedAt: input.status === "DONE" ? new Date() : null,
      });
      await this.projects.record(tx, context, projectId, "project.task_status_changed", permission, {
        before: { taskId, status: before.status },
        after: { taskId, status: input.status },
      });
    });
  }

  private async task(db: PrismaTx | PrismaService["client"], projectId: string, taskId: string) {
    const task = await db.projectTask.findUnique({ where: { id: taskId } });
    if (!task || task.projectId !== projectId) throw new ApiException(ErrorCode.NOT_FOUND);
    return task;
  }

  private async bumpTask(
    tx: PrismaTx,
    id: string,
    version: number,
    data: Prisma.ProjectTaskUncheckedUpdateManyInput,
  ) {
    const { count } = await tx.projectTask.updateMany({
      where: { id, version },
      data: { ...data, version: { increment: 1 } },
    });
    if (count === 0) throw staleVersion();
    return tx.projectTask.findUniqueOrThrow({ where: { id } });
  }

  // ─── Run sheet and schedule ─────────────────────────────────────────────────────────────────────

  addRunSheetItem(principal: Principal, context: RequestContext, projectId: string, input: RunSheetInput) {
    assertRange("endsAt", input.startsAt, input.endsAt);
    return this.change(
      principal,
      projectId,
      "operations.manage",
      { allowCompleted: false },
      async (tx, project) => {
        if (input.ownerId) await this.projects.assertOnTeam(project, input.ownerId, "ownerId");
        const item = await tx.runSheetItem.create({
          data: {
            projectId,
            kind: input.kind,
            startsAt: input.startsAt,
            endsAt: input.endsAt ?? null,
            title: input.title,
            location: input.location ?? null,
            ownerId: input.ownerId ?? null,
            notes: input.notes ?? null,
            done: input.done ?? false,
          },
        });
        await this.projects.record(tx, context, projectId, "project.run_sheet_added", "operations.manage", {
          after: { itemId: item.id, kind: item.kind, title: item.title, startsAt: item.startsAt },
        });
      },
    );
  }

  updateRunSheetItem(
    principal: Principal,
    context: RequestContext,
    projectId: string,
    itemId: string,
    input: Partial<RunSheetInput>,
  ) {
    return this.change(
      principal,
      projectId,
      "operations.manage",
      { allowCompleted: false },
      async (tx, project) => {
        const before = await tx.runSheetItem.findUnique({ where: { id: itemId } });
        if (!before || before.projectId !== projectId) throw new ApiException(ErrorCode.NOT_FOUND);
        assertRange(
          "endsAt",
          input.startsAt ?? before.startsAt,
          input.endsAt === undefined ? before.endsAt : input.endsAt,
        );
        if (input.ownerId) await this.projects.assertOnTeam(project, input.ownerId, "ownerId");
        const after = await tx.runSheetItem.update({ where: { id: itemId }, data: input });
        await this.projects.record(tx, context, projectId, "project.run_sheet_updated", "operations.manage", {
          before: { itemId, title: before.title, startsAt: before.startsAt, done: before.done },
          after: { itemId, title: after.title, startsAt: after.startsAt, done: after.done },
        });
      },
    );
  }

  removeRunSheetItem(principal: Principal, context: RequestContext, projectId: string, itemId: string) {
    return this.change(principal, projectId, "operations.manage", { allowCompleted: false }, async (tx) => {
      const before = await tx.runSheetItem.findUnique({ where: { id: itemId } });
      if (!before || before.projectId !== projectId) throw new ApiException(ErrorCode.NOT_FOUND);
      await tx.runSheetItem.delete({ where: { id: itemId } });
      await this.projects.record(tx, context, projectId, "project.run_sheet_removed", "operations.manage", {
        before: { itemId, kind: before.kind, title: before.title, startsAt: before.startsAt },
      });
    });
  }

  // ─── Budget and expenses ────────────────────────────────────────────────────────────────────────

  addBudgetLine(
    principal: Principal,
    context: RequestContext,
    projectId: string,
    input: { category: RequirementCategory; description: string; estimateMinor: number },
  ) {
    return this.change(principal, projectId, "operations.manage", { allowCompleted: false }, async (tx) => {
      const last = await tx.budgetLine.aggregate({ where: { projectId }, _max: { sortOrder: true } });
      const line = await tx.budgetLine.create({
        data: {
          projectId,
          category: input.category,
          description: input.description,
          estimateMinor: BigInt(input.estimateMinor),
          sortOrder: (last._max.sortOrder ?? -1) + 1,
        },
      });
      await this.projects.record(tx, context, projectId, "project.budget_line_added", "operations.manage", {
        after: {
          lineId: line.id,
          category: line.category,
          description: line.description,
          estimateMinor: input.estimateMinor,
        },
      });
    });
  }

  updateBudgetLine(
    principal: Principal,
    context: RequestContext,
    projectId: string,
    lineId: string,
    input: { category?: RequirementCategory; description?: string; estimateMinor?: number },
  ) {
    return this.change(principal, projectId, "operations.manage", { allowCompleted: false }, async (tx) => {
      const before = await tx.budgetLine.findUnique({ where: { id: lineId } });
      if (!before || before.projectId !== projectId) throw new ApiException(ErrorCode.NOT_FOUND);
      const { estimateMinor, ...fields } = input;
      const after = await tx.budgetLine.update({
        where: { id: lineId },
        data: { ...fields, ...(estimateMinor === undefined ? {} : { estimateMinor: BigInt(estimateMinor) }) },
      });
      await this.projects.record(tx, context, projectId, "project.budget_line_updated", "operations.manage", {
        before: {
          lineId,
          category: before.category,
          description: before.description,
          estimateMinor: Number(before.estimateMinor),
        },
        after: {
          lineId,
          category: after.category,
          description: after.description,
          estimateMinor: Number(after.estimateMinor),
        },
      });
    });
  }

  addExpense(
    principal: Principal,
    context: RequestContext,
    projectId: string,
    input: {
      budgetLineId?: string | null;
      category: RequirementCategory;
      description: string;
      amountMinor: number;
      incurredOn: Date;
      vendorName?: string | null;
      invoiceRef?: string | null;
    },
  ) {
    if (input.incurredOn > todayInIndia())
      throw invalidFields({ incurredOn: "An expense cannot be dated in the future." });
    // Post-event expenses arrive after completion, so they may be recorded on a completed project.
    return this.change(principal, projectId, "operations.manage", { allowCompleted: true }, async (tx) => {
      if (input.budgetLineId) {
        const line = await tx.budgetLine.findUnique({ where: { id: input.budgetLineId } });
        if (!line || line.projectId !== projectId)
          throw invalidFields({ budgetLineId: "Choose one of this project's budget lines." });
      }
      const expense = await tx.projectExpense.create({
        data: {
          projectId,
          budgetLineId: input.budgetLineId ?? null,
          category: input.category,
          description: input.description,
          amountMinor: BigInt(input.amountMinor),
          incurredOn: input.incurredOn,
          vendorName: input.vendorName ?? null,
          invoiceRef: input.invoiceRef ?? null,
          recordedById: principal.id,
        },
      });
      await this.projects.record(tx, context, projectId, "project.expense_recorded", "operations.manage", {
        after: {
          expenseId: expense.id,
          category: expense.category,
          amountMinor: input.amountMinor,
          incurredOn: expense.incurredOn,
          vendorName: expense.vendorName,
        },
      });
    });
  }

  voidExpense(
    principal: Principal,
    context: RequestContext,
    projectId: string,
    expenseId: string,
    reason: string,
  ) {
    return this.change(principal, projectId, "operations.manage", { allowCompleted: true }, async (tx) => {
      const before = await tx.projectExpense.findUnique({ where: { id: expenseId } });
      if (!before || before.projectId !== projectId) throw new ApiException(ErrorCode.NOT_FOUND);
      if (before.status !== "RECORDED") throw invalidTransition(before.status, "voiding");
      await tx.projectExpense.update({
        where: { id: expenseId },
        data: { status: "VOID", voidReason: reason },
      });
      await this.projects.record(tx, context, projectId, "project.expense_voided", "operations.manage", {
        before: { expenseId, status: "RECORDED", amountMinor: Number(before.amountMinor) },
        after: { expenseId, status: "VOID" },
        reason,
      });
    });
  }

  // ─── Incidents ──────────────────────────────────────────────────────────────────────────────────

  async incidents(
    principal: Principal,
    query: PageQuery & {
      status?: IncidentStatus[];
      severity?: (typeof INCIDENT_SEVERITIES)[number][];
      projectId?: string;
    },
  ) {
    const where: Prisma.ProjectIncidentWhereInput = {
      AND: [
        { project: this.projects.whereFor(principal, "operations.read") },
        query.status ? { status: { in: query.status } } : {},
        query.severity ? { severity: { in: query.severity } } : {},
        query.projectId ? { projectId: query.projectId } : {},
      ],
    };
    const [rows, total] = await Promise.all([
      this.prisma.client.projectIncident.findMany({
        where,
        include: { project: { select: { id: true, name: true } } },
        orderBy: [{ occurredAt: "desc" }, { id: "asc" }],
        ...pageWindow(query),
      }),
      this.prisma.client.projectIncident.count({ where }),
    ]);
    const names = await this.staff.namesOf(rows.flatMap((row) => [row.reportedById, row.assigneeId]));
    return {
      items: rows.map((row) => ({
        id: row.id,
        title: row.title,
        category: row.category,
        severity: row.severity,
        status: row.status as IncidentStatus,
        occurredAt: row.occurredAt,
        location: row.location,
        project: row.project,
        reportedBy: row.reportedById
          ? { id: row.reportedById, fullName: names.get(row.reportedById) ?? null }
          : null,
        assignee: row.assigneeId ? { id: row.assigneeId, fullName: names.get(row.assigneeId) ?? null } : null,
        version: row.version,
      })),
      total,
    };
  }

  reportIncident(principal: Principal, context: RequestContext, projectId: string, input: IncidentInput) {
    if (input.occurredAt.getTime() > Date.now() + 5 * 60_000) {
      throw invalidFields({ occurredAt: "An incident cannot be in the future." });
    }
    return this.change(
      principal,
      projectId,
      "operations.incidents.report",
      { allowCompleted: true },
      async (tx) => {
        const incident = await tx.projectIncident.create({
          data: {
            projectId,
            title: input.title,
            description: input.description,
            category: input.category,
            severity: input.severity,
            occurredAt: input.occurredAt,
            location: input.location ?? null,
            reportedById: principal.id,
          },
        });
        await this.projects.record(
          tx,
          context,
          projectId,
          "project.incident_reported",
          "operations.incidents.report",
          {
            after: {
              incidentId: incident.id,
              title: incident.title,
              category: incident.category,
              severity: incident.severity,
            },
          },
        );
      },
    );
  }

  updateIncident(
    principal: Principal,
    context: RequestContext,
    projectId: string,
    incidentId: string,
    input: {
      status?: IncidentStatus;
      severity?: (typeof INCIDENT_SEVERITIES)[number];
      assigneeId?: string | null;
      resolution?: string | null;
      version: number;
    },
  ) {
    return this.change(
      principal,
      projectId,
      "operations.manage",
      { allowCompleted: true },
      async (tx, project) => {
        const before = await tx.projectIncident.findUnique({ where: { id: incidentId } });
        if (!before || before.projectId !== projectId) throw new ApiException(ErrorCode.NOT_FOUND);
        if (before.status === "CLOSED") throw invalidTransition(before.status, "changing a closed incident");
        const resolution = input.resolution === undefined ? before.resolution : input.resolution;
        if (input.status && input.status !== before.status) {
          assertIncidentMove(before.status as IncidentStatus, input.status, resolution);
        }
        if (input.assigneeId) await this.projects.assertOnTeam(project, input.assigneeId, "assigneeId");
        const status = input.status ?? before.status;
        const resolved = status === "RESOLVED" || status === "CLOSED";
        const { count } = await tx.projectIncident.updateMany({
          where: { id: incidentId, version: input.version },
          data: {
            status,
            ...(input.severity ? { severity: input.severity } : {}),
            ...(input.assigneeId !== undefined ? { assigneeId: input.assigneeId } : {}),
            resolution,
            resolvedAt: resolved ? (before.resolvedAt ?? new Date()) : null,
            version: { increment: 1 },
          },
        });
        if (count === 0) throw staleVersion();
        await this.projects.record(tx, context, projectId, "project.incident_updated", "operations.manage", {
          before: {
            incidentId,
            status: before.status,
            severity: before.severity,
            assigneeId: before.assigneeId,
          },
          after: {
            incidentId,
            status,
            severity: input.severity ?? before.severity,
            assigneeId: input.assigneeId === undefined ? before.assigneeId : input.assigneeId,
          },
          reason: input.resolution ?? null,
        });
      },
    );
  }
}

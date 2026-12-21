import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from "@nestjs/common";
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
import { REQUIREMENT_CATEGORIES } from "../crm/index.js";
import {
  INCIDENT_CATEGORIES,
  INCIDENT_SEVERITIES,
  INCIDENT_STATUSES,
  PROJECT_STATUSES,
  RUN_SHEET_KINDS,
  TASK_PRIORITIES,
  TASK_STATUSES,
} from "./operations-rules.js";
import { ProjectWorkService } from "./project-work.service.js";
import { ProjectsService } from "./projects.service.js";

const idParam = z.object({ id: z.uuid() });
const taskParam = z.object({ id: z.uuid(), taskId: z.uuid() });
const itemParam = z.object({ id: z.uuid(), itemId: z.uuid() });
const lineParam = z.object({ id: z.uuid(), lineId: z.uuid() });
const expenseParam = z.object({ id: z.uuid(), expenseId: z.uuid() });
const incidentParam = z.object({ id: z.uuid(), incidentId: z.uuid() });
const memberParam = z.object({ id: z.uuid(), staffId: z.uuid() });

const instant = z.iso.datetime({ offset: true });
const day = z.iso.date();
const toDate = (value: string) => new Date(value);
const optionalInstant = (value: string | null | undefined) =>
  value === undefined ? undefined : value === null ? null : new Date(value);
const optionalText = (max: number) => z.string().trim().max(max).nullable().optional();
const version = z.number().int().min(1);
const reason = z.string().trim().min(5).max(500);
/** A technical bound so amounts fit every client's number type; not a business limit. */
const amountMinor = z.number().int().min(0).max(999_999_999_999);
const flag = z
  .enum(["true", "false"])
  .transform((value) => value === "true")
  .optional();

const projectFields = z.object({
  name: z.string().trim().min(3).max(160).optional(),
  managerId: z.uuid().optional(),
  startsAt: instant.nullable().optional(),
  endsAt: instant.nullable().optional(),
  venue: optionalText(200),
  city: optionalText(120),
  guestCount: z.number().int().min(1).max(100_000).nullable().optional(),
  summary: optionalText(2000),
});
const projectCreate = projectFields.extend({ leadId: z.uuid() });
const projectUpdate = projectFields.extend({ version });
const projectList = pageQuerySchema.extend({
  q: searchSchema,
  status: enumListFilter(PROJECT_STATUSES),
  startsFrom: instant.optional(),
  startsTo: instant.optional(),
  mine: flag,
});
const statusSchema = z.object({ status: z.enum(PROJECT_STATUSES), reason: reason.optional(), version });
const memberSchema = z.object({ staffId: z.uuid(), role: optionalText(80) });

const taskFields = z.object({
  title: z.string().trim().min(3).max(160),
  description: optionalText(2000),
  assigneeId: z.uuid().nullable().optional(),
  dueAt: instant.nullable().optional(),
  priority: z.enum(TASK_PRIORITIES).optional(),
});
const taskUpdate = taskFields.partial().extend({ version });
const taskStatus = z.object({ status: z.enum(TASK_STATUSES), version });
const taskList = pageQuerySchema.extend({
  assignee: z.union([z.literal("me"), z.uuid()]).optional(),
  status: enumListFilter(TASK_STATUSES),
  projectId: z.uuid().optional(),
  overdue: flag,
});

const runSheetFields = z.object({
  kind: z.enum(RUN_SHEET_KINDS),
  startsAt: instant,
  endsAt: instant.nullable().optional(),
  title: z.string().trim().min(2).max(160),
  location: optionalText(160),
  ownerId: z.uuid().nullable().optional(),
  notes: optionalText(1000),
  done: z.boolean().optional(),
});
const runSheetUpdate = runSheetFields.partial();

const budgetFields = z.object({
  category: z.enum(REQUIREMENT_CATEGORIES),
  description: z.string().trim().min(2).max(300),
  estimateMinor: amountMinor,
});
const budgetUpdate = budgetFields.partial();
const expenseSchema = z.object({
  budgetLineId: z.uuid().nullable().optional(),
  category: z.enum(REQUIREMENT_CATEGORIES),
  description: z.string().trim().min(2).max(300),
  amountMinor: amountMinor.min(1),
  incurredOn: day,
  vendorName: optionalText(160),
  invoiceRef: optionalText(80),
});
const voidSchema = z.object({ reason });

const incidentSchema = z.object({
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().min(5).max(5000),
  category: z.enum(INCIDENT_CATEGORIES),
  severity: z.enum(INCIDENT_SEVERITIES),
  occurredAt: instant,
  location: optionalText(160),
});
const incidentUpdate = z.object({
  status: z.enum(INCIDENT_STATUSES).optional(),
  severity: z.enum(INCIDENT_SEVERITIES).optional(),
  assigneeId: z.uuid().nullable().optional(),
  resolution: optionalText(5000),
  version,
});
const incidentList = pageQuerySchema.extend({
  status: enumListFilter(INCIDENT_STATUSES),
  severity: enumListFilter(INCIDENT_SEVERITIES),
  projectId: z.uuid().optional(),
});

@ApiTags("operations")
@ApiBearerAuth("session")
@Controller({ path: "admin/operations", version: "1" })
export class OperationsController {
  private readonly projects: ProjectsService;
  private readonly work: ProjectWorkService;

  constructor(projects: ProjectsService, work: ProjectWorkService) {
    this.projects = projects;
    this.work = work;
  }

  @Get("dashboard")
  @RequirePermission("operations.read")
  @ApiOperation({ summary: "Upcoming projects, overdue tasks, open incidents and budget against spend" })
  dashboard(@CurrentPrincipal() principal: Principal) {
    return this.projects.dashboard(principal);
  }

  @Get("startable-leads")
  @RequirePermission("operations.manage")
  @ApiOperation({ summary: "Won leads with no project yet" })
  startable() {
    return this.projects.startable();
  }

  @Get("tasks")
  @RequirePermission("operations.read")
  @ApiOperation({ summary: "Tasks across the projects the caller can see" })
  async tasks(
    @CurrentPrincipal() principal: Principal,
    @Query({ schema: taskList }) query: z.output<typeof taskList>,
  ) {
    const { items, total } = await this.work.tasks(principal, query);
    return new ApiResult(items, pageMeta(query, total));
  }

  @Get("incidents")
  @RequirePermission("operations.read")
  @ApiOperation({ summary: "Incidents across the projects the caller can see" })
  async incidents(
    @CurrentPrincipal() principal: Principal,
    @Query({ schema: incidentList }) query: z.output<typeof incidentList>,
  ) {
    const { items, total } = await this.work.incidents(principal, query);
    return new ApiResult(items, pageMeta(query, total));
  }

  @Get("projects")
  @RequirePermission("operations.read")
  @ApiOperation({ summary: "Event projects in the caller's scope" })
  async list(
    @CurrentPrincipal() principal: Principal,
    @Query({ schema: projectList }) query: z.output<typeof projectList>,
  ) {
    const { items, total } = await this.projects.list(principal, {
      ...query,
      startsFrom: query.startsFrom ? toDate(query.startsFrom) : undefined,
      startsTo: query.startsTo ? toDate(query.startsTo) : undefined,
    });
    return new ApiResult(items, pageMeta(query, total));
  }

  @Post("projects")
  @RequirePermission("operations.manage")
  @ApiOperation({ summary: "Start a project from a won lead (one per lead; you manage it by default)" })
  create(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Body({ schema: projectCreate }) body: z.output<typeof projectCreate>,
  ) {
    return this.projects.create(principal, context, {
      ...body,
      startsAt: optionalInstant(body.startsAt),
      endsAt: optionalInstant(body.endsAt),
    });
  }

  @Get("projects/:id")
  @RequirePermission("operations.read")
  @ApiOperation({
    summary: "A project with team, requirements, tasks, run sheet, budget, expenses and incidents",
  })
  detail(
    @CurrentPrincipal() principal: Principal,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
  ) {
    return this.projects.detail(principal, params.id);
  }

  @Get("projects/:id/activity")
  @RequirePermission("operations.read")
  @ApiOperation({ summary: "Audit history of a project and everything in it" })
  activity(
    @CurrentPrincipal() principal: Principal,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
  ) {
    return this.projects.activity(principal, params.id);
  }

  @Patch("projects/:id")
  @RequirePermission("operations.manage")
  @ApiOperation({ summary: "Edit a project's details (send the version you edited)" })
  update(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: projectUpdate }) body: z.output<typeof projectUpdate>,
  ) {
    return this.projects.update(principal, context, params.id, {
      ...body,
      startsAt: optionalInstant(body.startsAt),
      endsAt: optionalInstant(body.endsAt),
    });
  }

  @Post("projects/:id/status")
  @HttpCode(200)
  @RequirePermission("operations.manage")
  @ApiOperation({ summary: "Move the project forward, or cancel it with a reason" })
  status(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: statusSchema }) body: z.output<typeof statusSchema>,
  ) {
    return this.projects.setStatus(principal, context, params.id, body);
  }

  @Post("projects/:id/members")
  @RequirePermission("operations.manage")
  @ApiOperation({ summary: "Add an active staff member to the project team" })
  addMember(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: memberSchema }) body: z.output<typeof memberSchema>,
  ) {
    return this.projects.addMember(principal, context, params.id, body);
  }

  @Delete("projects/:id/members/:staffId")
  @RequirePermission("operations.manage")
  @ApiOperation({ summary: "Remove someone from the team (their open tasks must be reassigned first)" })
  removeMember(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: memberParam }) params: z.output<typeof memberParam>,
  ) {
    return this.projects.removeMember(principal, context, params.id, params.staffId);
  }

  @Post("projects/:id/tasks")
  @RequirePermission("operations.manage")
  @ApiOperation({ summary: "Add a task (the assignee must be on the team)" })
  addTask(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: taskFields }) body: z.output<typeof taskFields>,
  ) {
    return this.work.addTask(principal, context, params.id, { ...body, dueAt: optionalInstant(body.dueAt) });
  }

  @Patch("projects/:id/tasks/:taskId")
  @RequirePermission("operations.manage")
  @ApiOperation({ summary: "Edit or reassign a task" })
  updateTask(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: taskParam }) params: z.output<typeof taskParam>,
    @Body({ schema: taskUpdate }) body: z.output<typeof taskUpdate>,
  ) {
    return this.work.updateTask(principal, context, params.id, params.taskId, {
      ...body,
      dueAt: optionalInstant(body.dueAt),
    });
  }

  @Post("projects/:id/tasks/:taskId/status")
  @HttpCode(200)
  @RequirePermission("operations.read")
  @ApiOperation({ summary: "Move a task (its assignee, or anyone who manages the project)" })
  taskStatus(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: taskParam }) params: z.output<typeof taskParam>,
    @Body({ schema: taskStatus }) body: z.output<typeof taskStatus>,
  ) {
    return this.work.setTaskStatus(principal, context, params.id, params.taskId, body);
  }

  @Post("projects/:id/run-sheet")
  @RequirePermission("operations.manage")
  @ApiOperation({ summary: "Add a run sheet cue or a schedule milestone" })
  addRunSheet(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: runSheetFields }) body: z.output<typeof runSheetFields>,
  ) {
    return this.work.addRunSheetItem(principal, context, params.id, {
      ...body,
      startsAt: toDate(body.startsAt),
      endsAt: optionalInstant(body.endsAt),
    });
  }

  @Patch("projects/:id/run-sheet/:itemId")
  @RequirePermission("operations.manage")
  @ApiOperation({ summary: "Edit a run sheet item or mark it done" })
  updateRunSheet(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: itemParam }) params: z.output<typeof itemParam>,
    @Body({ schema: runSheetUpdate }) body: z.output<typeof runSheetUpdate>,
  ) {
    return this.work.updateRunSheetItem(principal, context, params.id, params.itemId, {
      ...body,
      startsAt: body.startsAt ? toDate(body.startsAt) : undefined,
      endsAt: optionalInstant(body.endsAt),
    });
  }

  @Delete("projects/:id/run-sheet/:itemId")
  @RequirePermission("operations.manage")
  @ApiOperation({ summary: "Remove a run sheet item" })
  removeRunSheet(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: itemParam }) params: z.output<typeof itemParam>,
  ) {
    return this.work.removeRunSheetItem(principal, context, params.id, params.itemId);
  }

  @Post("projects/:id/budget-lines")
  @RequirePermission("operations.manage")
  @ApiOperation({ summary: "Add a budget estimate line" })
  addBudget(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: budgetFields }) body: z.output<typeof budgetFields>,
  ) {
    return this.work.addBudgetLine(principal, context, params.id, body);
  }

  @Patch("projects/:id/budget-lines/:lineId")
  @RequirePermission("operations.manage")
  @ApiOperation({ summary: "Edit a budget estimate line" })
  updateBudget(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: lineParam }) params: z.output<typeof lineParam>,
    @Body({ schema: budgetUpdate }) body: z.output<typeof budgetUpdate>,
  ) {
    return this.work.updateBudgetLine(principal, context, params.id, params.lineId, body);
  }

  @Post("projects/:id/expenses")
  @RequirePermission("operations.manage")
  @ApiOperation({ summary: "Record an expense (a record only: no approval or payment)" })
  addExpense(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: expenseSchema }) body: z.output<typeof expenseSchema>,
  ) {
    return this.work.addExpense(principal, context, params.id, {
      ...body,
      incurredOn: new Date(`${body.incurredOn}T00:00:00.000Z`),
    });
  }

  @Post("projects/:id/expenses/:expenseId/void")
  @HttpCode(200)
  @RequirePermission("operations.manage")
  @ApiOperation({ summary: "Void an expense record (kept, never deleted)" })
  voidExpense(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: expenseParam }) params: z.output<typeof expenseParam>,
    @Body({ schema: voidSchema }) body: z.output<typeof voidSchema>,
  ) {
    return this.work.voidExpense(principal, context, params.id, params.expenseId, body.reason);
  }

  @Post("projects/:id/incidents")
  @RequirePermission("operations.incidents.report")
  @ApiOperation({ summary: "Report an incident on the project" })
  reportIncident(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: incidentSchema }) body: z.output<typeof incidentSchema>,
  ) {
    return this.work.reportIncident(principal, context, params.id, {
      ...body,
      occurredAt: toDate(body.occurredAt),
    });
  }

  @Patch("projects/:id/incidents/:incidentId")
  @RequirePermission("operations.manage")
  @ApiOperation({ summary: "Triage, assign, resolve or close an incident (resolving needs a resolution)" })
  updateIncident(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: incidentParam }) params: z.output<typeof incidentParam>,
    @Body({ schema: incidentUpdate }) body: z.output<typeof incidentUpdate>,
  ) {
    return this.work.updateIncident(principal, context, params.id, params.incidentId, body);
  }
}

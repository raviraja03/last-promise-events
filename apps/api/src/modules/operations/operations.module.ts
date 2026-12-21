import { Module } from "@nestjs/common";

import { AuditModule } from "../audit/index.js";
import { CrmModule } from "../crm/index.js";
import { RbacModule } from "../rbac/index.js";
import { UsersModule } from "../users/index.js";
import { OperationsController } from "./operations.controller.js";
import { ProjectWorkService } from "./project-work.service.js";
import { ProjectsService } from "./projects.service.js";

/**
 * Operations (Phase 6, D24): managed-event delivery. A won lead becomes a project with a manager and a
 * team, tasks, a run sheet and operational schedule, budget estimates, expense records (no approval or
 * payment) and incidents. Notes and files go through the CRM (registered as the "project" subject).
 * Scope: OWNED_RECORD = I manage the project or am on its team.
 * Owns: event_projects, project_members, project_tasks, run_sheet_items, budget_lines, project_expenses,
 *   project_incidents. Depends on: audit, crm, rbac, users.
 */
@Module({
  imports: [AuditModule, CrmModule, RbacModule, UsersModule],
  controllers: [OperationsController],
  providers: [ProjectsService, ProjectWorkService],
})
export class OperationsModule {}

import { Module } from "@nestjs/common";

/**
 * Operations: Event delivery: projects, tasks, run of show, budgets, vendors, incidents and feedback.
 *
 * Phase 3 (now): module boundary only. No routes, providers or table access yet.
 * Built in: execution-plan Phase 8.
 * Owns (future): event_projects, event_tasks, run_of_show_items, event_budgets, event_expenses, vendors_internal, event_vendors, event_incidents, event_feedback.
 * Depends on (exported services only, ADR-004): events, crm, media.
 */
@Module({})
export class OperationsModule {}

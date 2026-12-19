import { Module } from "@nestjs/common";

/**
 * Crm: Leads, assignments, activities, tasks, customers, companies and proposals.
 *
 * Phase 3 (now): module boundary only. No routes, providers or table access yet.
 * Built in: execution-plan Phase 7.
 * Owns (future): leads, lead_sources, lead_assignments, lead_activities, crm_tasks, customers, companies, proposals.
 * Depends on (exported services only, ADR-004): enquiries, users.
 */
@Module({})
export class CrmModule {}

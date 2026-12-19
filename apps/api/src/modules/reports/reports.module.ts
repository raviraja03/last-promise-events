import { Module } from "@nestjs/common";

/**
 * Reports: Dashboards and audited exports, built on read-only views (the only module allowed to read across modules).
 *
 * Phase 3 (now): module boundary only. No routes, providers or table access yet.
 * Built in: execution-plan Phase 10.
 * Owns (future): export_jobs; read-only views.
 * Depends on (exported services only, ADR-004): all (read-only views).
 */
@Module({})
export class ReportsModule {}

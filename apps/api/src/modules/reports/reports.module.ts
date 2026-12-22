import { Module } from "@nestjs/common";

import { AuditModule } from "../audit/index.js";
import { RbacModule } from "../rbac/index.js";
import { ReportExportsService } from "./report-exports.service.js";
import { ReportGate } from "./report-gate.js";
import { ReportsController } from "./reports.controller.js";
import { ReportsService } from "./reports.service.js";

/**
 * Reports: the dashboard, reports and audited CSV exports (Phase 10, D28).
 *
 * The only module allowed to read across modules (ADR-004), and only through the read-only report_*
 * views (prisma/migrations/20261227090000_reporting_views), which carry no customer contact details.
 * It writes nothing except the audit entry for each export.
 * Owns: the report_* views. No tables (no summary tables or export jobs: D28.5, live queries only).
 * Depends on (exported services only, ADR-004): rbac (scope filters), audit (export entries).
 * Every report statement runs through ReportGate, a bulkhead that keeps reports from taking the whole
 * database pool (D29).
 */
@Module({
  imports: [AuditModule, RbacModule],
  controllers: [ReportsController],
  providers: [ReportsService, ReportExportsService, ReportGate],
  exports: [ReportsService],
})
export class ReportsModule {}

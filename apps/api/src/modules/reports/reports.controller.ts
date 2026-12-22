import { Controller, Get, Param, Query, Res, StreamableFile } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import type { Response } from "express";
import { z } from "zod";

import {
  Ctx,
  CurrentPrincipal,
  type Principal,
  type RequestContext,
  RequirePermission,
} from "../../common/auth/index.js";
import { ApiResult } from "../../common/http/index.js";
import { pageMeta, pageQuerySchema } from "../../common/pagination/index.js";
import { EXPORT_KEYS, ReportExportsService } from "./report-exports.service.js";
import { rangeQuerySchema } from "./report-range.js";
import { ReportsService } from "./reports.service.js";

const MINUTE = 60_000;
/** Reports run aggregate queries: a generous per-user rate, and fewer exports. */
const REPORT_LIMIT = { default: { limit: 60, ttl: MINUTE } };
const EXPORT_LIMIT = { default: { limit: 10, ttl: MINUTE } };

const eventsQuery = rangeQuerySchema.extend(pageQuerySchema.shape);
const exportParam = z.object({ report: z.enum(EXPORT_KEYS) });

/**
 * Reporting and the dashboard (Phase 10, D28). Read-only: no route changes any record. Each route's
 * permission is enforced here and the scope inside every query (ADR-007 §3).
 */
@ApiTags("reports")
@ApiBearerAuth("session")
@Controller({ path: "admin/reports", version: "1" })
export class ReportsController {
  private readonly reports: ReportsService;
  private readonly exports: ReportExportsService;

  constructor(reports: ReportsService, exports: ReportExportsService) {
    this.reports = reports;
    this.exports = exports;
  }

  @Get("access")
  @RequirePermission("reports.read")
  @ApiOperation({ summary: "Which report areas and exports the caller may see, and the events in scope" })
  async access(@CurrentPrincipal() principal: Principal) {
    return {
      access: this.reports.access(principal),
      exports: this.exports.available(principal),
      events: await this.reports.eventOptions(principal),
    };
  }

  @Get("dashboard")
  @RequirePermission("reports.read")
  @Throttle(REPORT_LIMIT)
  @ApiOperation({
    summary: "KPI cards and charts for the sections the caller may see (IST days, at most 366)",
  })
  dashboard(
    @CurrentPrincipal() principal: Principal,
    @Query({ schema: rangeQuerySchema }) query: z.output<typeof rangeQuerySchema>,
  ) {
    return this.reports.dashboard(principal, query);
  }

  @Get("events")
  @RequirePermission("reports.read")
  @Throttle(REPORT_LIMIT)
  @ApiOperation({ summary: "Event performance: capacity, sales, attendance and cancellations per event" })
  async events(
    @CurrentPrincipal() principal: Principal,
    @Query({ schema: eventsQuery }) query: z.output<typeof eventsQuery>,
  ) {
    const report = await this.reports.events(principal, query);
    return new ApiResult(report, pageMeta(query, report.totalItems));
  }

  @Get("bookings")
  @RequirePermission("reports.read")
  @Throttle(REPORT_LIMIT)
  @ApiOperation({ summary: "Bookings: totals, status, channel, conversion, cancellations and daily trend" })
  bookings(
    @CurrentPrincipal() principal: Principal,
    @Query({ schema: rangeQuerySchema }) query: z.output<typeof rangeQuerySchema>,
  ) {
    return this.reports.bookings(principal, query);
  }

  @Get("finance")
  @RequirePermission("reports.read", "payments.read")
  @Throttle(REPORT_LIMIT)
  @ApiOperation({
    summary: "Finance (recorded facts only): captured payments, collection, recorded tax, reconciliation",
  })
  finance(
    @CurrentPrincipal() principal: Principal,
    @Query({ schema: rangeQuerySchema }) query: z.output<typeof rangeQuerySchema>,
  ) {
    return this.reports.finance(principal, query);
  }

  @Get("crm")
  @RequirePermission("reports.read")
  @Throttle(REPORT_LIMIT)
  @ApiOperation({
    summary: "CRM: enquiry sources, lead conversion, pipeline, follow-ups and executives (GLOBAL scope)",
  })
  crm(
    @CurrentPrincipal() principal: Principal,
    @Query({ schema: rangeQuerySchema }) query: z.output<typeof rangeQuerySchema>,
  ) {
    return this.reports.crm(principal, query);
  }

  @Get("operations")
  @RequirePermission("reports.read")
  @Throttle(REPORT_LIMIT)
  @ApiOperation({
    summary: "Operations: tasks, budgets and expenses, incidents, staff activity (GLOBAL scope)",
  })
  operations(
    @CurrentPrincipal() principal: Principal,
    @Query({ schema: rangeQuerySchema }) query: z.output<typeof rangeQuerySchema>,
  ) {
    return this.reports.operations(principal, query);
  }

  @Get("exports/:report")
  @RequirePermission("reports.read", "reports.export")
  @Throttle(EXPORT_LIMIT)
  @ApiOperation({
    summary: "Download a report as CSV (audited, at most 50,000 rows, no customer contact details)",
  })
  async export(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: exportParam }) params: z.output<typeof exportParam>,
    @Query({ schema: rangeQuerySchema }) query: z.output<typeof rangeQuerySchema>,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const file = await this.exports.prepare(principal, context, params.report, query);
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Content-Disposition", `attachment; filename="${file.filename}"`);
    res.setHeader("X-Report-Rows", String(file.rows));
    return new StreamableFile(file.stream, { type: "text/csv; charset=utf-8" });
  }
}

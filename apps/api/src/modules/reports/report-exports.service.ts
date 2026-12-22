import { Readable } from "node:stream";

import { Injectable } from "@nestjs/common";

import type { Principal, RequestContext } from "../../common/auth/index.js";
import { ApiException, ErrorCode, invalidFields } from "../../common/http/index.js";
import { Prisma, PrismaService } from "../../infrastructure/prisma/index.js";
import { AuditService } from "../audit/index.js";
import { AuthzService, type ScopeFilter } from "../rbac/index.js";
import { type Cell, csvLine, percent, rupees } from "./csv.js";
import { ReportGate } from "./report-gate.js";
import { type RangeQuery, type ReportRange, resolveRange } from "./report-range.js";
import { col, eventFilterSql, eventScopeSql, istTimeSql, num, withinSql } from "./report-sql.js";
import { EVENT_RANGE_DEFAULTS, eventRow, ReportsService } from "./reports.service.js";

type Row = Record<string, unknown>;

/** D28.6: an export holds at most this many rows; narrow the range or pick an event for more. */
export const MAX_EXPORT_ROWS = 50_000;
/** Rows fetched per keyset page while streaming. */
export const EXPORT_BATCH = 1_000;

export const EXPORT_KEYS = [
  "events",
  "bookings",
  "payments",
  "tickets",
  "leads",
  "follow-ups",
  "tasks",
  "expenses",
  "incidents",
  "staff-activity",
] as const;
export type ExportKey = (typeof EXPORT_KEYS)[number];

type Access = "event" | "finance" | "global" | "staffActivity";

interface ExportContext {
  readonly finance: boolean;
  readonly now: Date;
}

interface ExportSpec {
  readonly title: string;
  readonly access: Access;
  /** The view and joins; the main view is aliased x. */
  readonly from: Prisma.Sql;
  readonly select: Prisma.Sql;
  /** The column the date range applies to, on x; also the first keyset column. */
  readonly rangeColumn: string;
  readonly rangeType: "timestamptz" | "date";
  readonly idColumn: string;
  readonly idType: "uuid" | "bigint";
  readonly header: (context: ExportContext) => readonly string[];
  readonly row: (row: Row, context: ExportContext) => readonly Cell[];
}

const staff = (alias: string, column: string) =>
  Prisma.sql`LEFT JOIN "report_staff" ${Prisma.raw(`"${alias}"`)} ON ${col(`${alias}.id`)} = ${col(`x.${column}`)}`;
const text = (value: unknown) => (value === null || value === undefined ? null : String(value));

function timeliness(
  status: unknown,
  due: unknown,
  completed: unknown,
  now: Date,
  done: string,
  open: readonly string[],
) {
  const dueAt = due as Date | null;
  if (!dueAt) return null;
  if (status === done) return completed && (completed as Date) <= dueAt ? "On time" : "Late";
  if (open.includes(String(status))) return dueAt < now ? "Overdue" : "Not yet due";
  return "Cancelled";
}

const SPECS: Record<ExportKey, ExportSpec> = {
  events: {
    title: "Event performance",
    access: "event",
    from: Prisma.sql`"report_event_inventory" x`,
    select: Prisma.sql`x.*, ${istTimeSql("x.starts_at", "starts_ist")}`,
    rangeColumn: "starts_at",
    rangeType: "timestamptz",
    idColumn: "event_id",
    idType: "uuid",
    header: ({ finance }) => [
      "Event",
      "City",
      "Status",
      "Starts (IST)",
      "Capacity",
      "Sold",
      "Held",
      "Available",
      "Sell-through %",
      "Confirmed orders",
      "Tickets booked",
      "Cancelled orders",
      "Cancelled after confirmation",
      "Expired orders",
      "Tickets issued",
      "Checked in",
      "Tickets cancelled",
      "Attendance %",
      ...(finance ? ["Gross captured (INR)"] : []),
    ],
    row: (row, { finance }) => {
      const event = eventRow(row);
      const stats = row.stats as Row;
      return [
        event.title,
        event.cityName,
        event.status,
        text(row.starts_ist),
        event.capacity,
        event.sold,
        event.held,
        event.available,
        percent(event.sellThrough),
        num(stats.ordersConfirmed),
        num(stats.ticketsBooked),
        num(stats.ordersCancelled),
        num(stats.ordersCancelledAfterConfirmation),
        num(stats.ordersExpired),
        num(stats.ticketsIssued),
        num(stats.ticketsCheckedIn),
        num(stats.ticketsCancelled),
        percent(stats.attendanceRate as number | null),
        ...(finance ? [rupees(stats.grossCapturedMinor ?? 0)] : []),
      ];
    },
  },
  bookings: {
    title: "Bookings",
    access: "event",
    from: Prisma.sql`"report_ticket_orders" x ${staff("s", "created_by_staff_id")}`,
    select: Prisma.sql`x."reference", x."event_title", x."status", x."channel", x."ticket_count",
      x."subtotal_minor", x."fee_minor", x."tax_minor", x."total_minor", x."pricing_provisional",
      ${istTimeSql("x.created_at", "created_ist")}, ${istTimeSql("x.first_confirmed_at", "confirmed_ist")},
      ${istTimeSql("x.cancelled_at", "cancelled_ist")}, ${istTimeSql("x.expired_at", "expired_ist")},
      s."full_name" AS "staff_name"`,
    rangeColumn: "created_at",
    rangeType: "timestamptz",
    idColumn: "id",
    idType: "uuid",
    header: ({ finance }) => [
      "Reference",
      "Event",
      "Status",
      "Channel",
      "Tickets",
      ...(finance
        ? ["Subtotal (INR)", "Booking fee (INR)", "GST (INR)", "Total (INR)", "Pricing provisional"]
        : []),
      "Created (IST)",
      "Confirmed (IST)",
      "Cancelled (IST)",
      "Expired (IST)",
      "Booked by staff",
    ],
    row: (row, { finance }) => [
      text(row.reference),
      text(row.event_title),
      text(row.status),
      text(row.channel),
      num(row.ticket_count),
      ...(finance
        ? [
            rupees(row.subtotal_minor),
            rupees(row.fee_minor),
            rupees(row.tax_minor),
            rupees(row.total_minor),
            Boolean(row.pricing_provisional),
          ]
        : []),
      text(row.created_ist),
      text(row.confirmed_ist),
      text(row.cancelled_ist),
      text(row.expired_ist),
      text(row.staff_name),
    ],
  },
  payments: {
    title: "Payments",
    access: "finance",
    from: Prisma.sql`"report_payments" x`,
    select: Prisma.sql`x."order_reference", x."event_title", x."order_status", x."provider", x."amount_minor",
      x."status", ${istTimeSql("x.created_at", "created_ist")}, ${istTimeSql("x.captured_at", "captured_ist")}`,
    rangeColumn: "created_at",
    rangeType: "timestamptz",
    idColumn: "id",
    idType: "uuid",
    header: () => [
      "Order reference",
      "Event",
      "Order status",
      "Provider",
      "Amount (INR)",
      "Payment status",
      "Started (IST)",
      "Captured (IST)",
    ],
    row: (row) => [
      text(row.order_reference),
      text(row.event_title),
      text(row.order_status),
      text(row.provider),
      rupees(row.amount_minor),
      text(row.status),
      text(row.created_ist),
      text(row.captured_ist),
    ],
  },
  tickets: {
    title: "Tickets",
    access: "event",
    from: Prisma.sql`"report_tickets" x LEFT JOIN "report_event_inventory" e ON e."event_id" = x."event_id"`,
    select: Prisma.sql`x."number", x."order_reference", e."title", x."ticket_type_name", x."status",
      ${istTimeSql("x.issued_at", "issued_ist")}, ${istTimeSql("x.checked_in_at", "checked_in_ist")},
      ${istTimeSql("x.cancelled_at", "cancelled_ist")}`,
    rangeColumn: "issued_at",
    rangeType: "timestamptz",
    idColumn: "id",
    idType: "uuid",
    header: () => [
      "Ticket number",
      "Order reference",
      "Event",
      "Ticket type",
      "Status",
      "Issued (IST)",
      "Checked in (IST)",
      "Cancelled (IST)",
    ],
    row: (row) => [
      text(row.number),
      text(row.order_reference),
      text(row.title),
      text(row.ticket_type_name),
      text(row.status),
      text(row.issued_ist),
      text(row.checked_in_ist),
      text(row.cancelled_ist),
    ],
  },
  leads: {
    title: "Leads",
    access: "global",
    from: Prisma.sql`"report_crm_leads" x ${staff("s", "assignee_id")}`,
    select: Prisma.sql`x."id", x."stage", x."source", s."full_name" AS "assignee", x."budget_minor",
      ${istTimeSql("x.created_at", "created_ist")}, ${istTimeSql("x.won_at", "won_ist")},
      ${istTimeSql("x.lost_at", "lost_ist")}`,
    rangeColumn: "created_at",
    rangeType: "timestamptz",
    idColumn: "id",
    idType: "uuid",
    header: () => [
      "Lead ID",
      "Stage",
      "Source",
      "Assigned to",
      "Estimated budget (INR)",
      "Created (IST)",
      "Won (IST)",
      "Lost (IST)",
    ],
    row: (row) => [
      text(row.id),
      text(row.stage),
      text(row.source),
      text(row.assignee),
      rupees(row.budget_minor),
      text(row.created_ist),
      text(row.won_ist),
      text(row.lost_ist),
    ],
  },
  "follow-ups": {
    title: "Follow-ups",
    access: "global",
    from: Prisma.sql`"report_follow_ups" x ${staff("s", "assignee_id")}`,
    select: Prisma.sql`x."id", x."subject_type", s."full_name" AS "assignee", x."status", x."due_at", x."completed_at",
      ${istTimeSql("x.due_at", "due_ist")}, ${istTimeSql("x.completed_at", "completed_ist")}`,
    rangeColumn: "due_at",
    rangeType: "timestamptz",
    idColumn: "id",
    idType: "uuid",
    header: () => [
      "Follow-up ID",
      "Subject",
      "Assigned to",
      "Status",
      "Due (IST)",
      "Completed (IST)",
      "Timeliness",
    ],
    row: (row, { now }) => [
      text(row.id),
      text(row.subject_type),
      text(row.assignee),
      text(row.status),
      text(row.due_ist),
      text(row.completed_ist),
      timeliness(row.status, row.due_at, row.completed_at, now, "DONE", ["OPEN"]),
    ],
  },
  tasks: {
    title: "Project tasks",
    access: "global",
    from: Prisma.sql`"report_project_tasks" x ${staff("s", "assignee_id")}`,
    select: Prisma.sql`x."id", x."project_name", x."status", x."priority", s."full_name" AS "assignee", x."due_at",
      x."completed_at", ${istTimeSql("x.due_at", "due_ist")}, ${istTimeSql("x.completed_at", "completed_ist")}`,
    rangeColumn: "due_at",
    rangeType: "timestamptz",
    idColumn: "id",
    idType: "uuid",
    header: () => [
      "Task ID",
      "Project",
      "Status",
      "Priority",
      "Assigned to",
      "Due (IST)",
      "Completed (IST)",
      "Timeliness",
    ],
    row: (row, { now }) => [
      text(row.id),
      text(row.project_name),
      text(row.status),
      text(row.priority),
      text(row.assignee),
      text(row.due_ist),
      text(row.completed_ist),
      timeliness(row.status, row.due_at, row.completed_at, now, "DONE", ["TODO", "IN_PROGRESS", "BLOCKED"]),
    ],
  },
  expenses: {
    title: "Project expenses",
    access: "global",
    from: Prisma.sql`"report_project_expenses" x`,
    select: Prisma.sql`x."id", x."project_name", x."category", x."vendor_name", x."amount_minor",
      to_char(x."incurred_on", 'YYYY-MM-DD') AS "incurred", x."status"`,
    rangeColumn: "incurred_on",
    rangeType: "date",
    idColumn: "id",
    idType: "uuid",
    header: () => ["Expense ID", "Project", "Category", "Vendor", "Amount (INR)", "Incurred on", "Status"],
    row: (row) => [
      text(row.id),
      text(row.project_name),
      text(row.category),
      text(row.vendor_name),
      rupees(row.amount_minor),
      text(row.incurred),
      text(row.status),
    ],
  },
  incidents: {
    title: "Incidents",
    access: "global",
    from: Prisma.sql`"report_project_incidents" x ${staff("s", "assignee_id")}`,
    select: Prisma.sql`x."id", x."project_name", x."category", x."severity", x."status", s."full_name" AS "assignee",
      ${istTimeSql("x.occurred_at", "occurred_ist")}, ${istTimeSql("x.resolved_at", "resolved_ist")},
      ROUND((EXTRACT(EPOCH FROM (x."resolved_at" - x."occurred_at")) / 3600)::numeric, 1)::text AS "hours"`,
    rangeColumn: "occurred_at",
    rangeType: "timestamptz",
    idColumn: "id",
    idType: "uuid",
    header: () => [
      "Incident ID",
      "Project",
      "Category",
      "Severity",
      "Status",
      "Assigned to",
      "Occurred (IST)",
      "Resolved (IST)",
      "Hours to resolve",
    ],
    row: (row) => [
      text(row.id),
      text(row.project_name),
      text(row.category),
      text(row.severity),
      text(row.status),
      text(row.assignee),
      text(row.occurred_ist),
      text(row.resolved_ist),
      text(row.hours),
    ],
  },
  "staff-activity": {
    title: "Staff activity",
    access: "staffActivity",
    from: Prisma.sql`"report_staff_activity" x ${staff("s", "actor_staff_id")}`,
    select: Prisma.sql`${istTimeSql("x.occurred_at", "occurred_ist")}, s."full_name" AS "actor", x."action",
      x."target_type", x."outcome"`,
    rangeColumn: "occurred_at",
    rangeType: "timestamptz",
    idColumn: "id",
    idType: "bigint",
    header: () => ["Time (IST)", "Staff", "Action", "Target type", "Outcome"],
    row: (row) => [
      text(row.occurred_ist),
      text(row.actor) ?? "System",
      text(row.action),
      text(row.target_type),
      text(row.outcome),
    ],
  },
};

export interface PreparedExport {
  readonly filename: string;
  readonly rows: number;
  readonly stream: Readable;
}

/**
 * CSV exports (Phase 10, D28.6). Needs reports.export AND the read access of the area (reports.read
 * at the same scope, plus payments.read for amounts and audit.read for staff activity); both scopes
 * apply inside the query. The row count is checked first (at most 50,000) and every export is audited
 * before streaming; rows then stream in keyset pages of 1,000, never loading the table into memory.
 * No export carries a customer's name, e-mail or phone: the views do not have them.
 */
@Injectable()
export class ReportExportsService {
  private readonly prisma: PrismaService;
  private readonly authz: AuthzService;
  private readonly gate: ReportGate;
  private readonly audit: AuditService;
  private readonly reports: ReportsService;

  constructor(
    prisma: PrismaService,
    authz: AuthzService,
    audit: AuditService,
    reports: ReportsService,
    gate: ReportGate,
  ) {
    this.gate = gate;
    this.prisma = prisma;
    this.authz = authz;
    this.audit = audit;
    this.reports = reports;
  }

  /** Which exports the caller may download (for the admin pages' buttons). */
  available(principal: Principal): ExportKey[] {
    const access = this.reports.access(principal);
    if (!access.export) return [];
    const exportGlobal = this.isGlobal(this.authz.scopeFilter(principal, "reports.export"));
    return EXPORT_KEYS.filter((key) => {
      switch (SPECS[key].access) {
        case "event":
          return access.events;
        case "finance":
          return access.finance;
        case "global":
          return access.crm && exportGlobal;
        case "staffActivity":
          return access.staffActivity && exportGlobal;
      }
    });
  }

  async prepare(
    principal: Principal,
    context: RequestContext,
    key: ExportKey,
    query: RangeQuery,
    now = new Date(),
  ) {
    const spec = SPECS[key];
    const exportScope = this.authz.scopeFilter(principal, "reports.export");
    const readScope = this.reports.readScope(principal);
    const scopes = this.assertAccess(principal, spec, exportScope, readScope);
    if (query.eventId && spec.access !== "event" && spec.access !== "finance") {
      throw invalidFields({ eventId: "This export is not tied to events: remove the event filter." });
    }
    const range = resolveRange(query, now, key === "events" ? EVENT_RANGE_DEFAULTS : {});
    await this.reports.assertEvent(scopes, query.eventId);
    const where = this.where(spec, range, scopes, query.eventId);
    const counted = await this.gate.run(() =>
      this.prisma.client.$queryRaw<{ rows: number }[]>(
        Prisma.sql`SELECT COUNT(*)::int AS "rows" FROM ${spec.from} WHERE ${where}`,
      ),
    );
    const rows = num(counted[0]?.rows);
    if (rows > MAX_EXPORT_ROWS) {
      throw invalidFields(
        {
          to: `This export has ${rows.toLocaleString("en-IN")} rows; one file holds at most ${MAX_EXPORT_ROWS.toLocaleString("en-IN")}.`,
        },
        "Narrow the date range or choose an event, then export again.",
      );
    }
    const exportContext: ExportContext = { finance: this.reports.access(principal).finance, now };
    await this.audit.record(context, {
      action: "report.exported",
      permissionKey: "reports.export",
      targetType: "report",
      targetId: key,
      after: {
        report: key,
        from: range.from,
        to: range.to,
        eventId: query.eventId ?? null,
        rows,
        amounts: exportContext.finance,
      },
    });
    const suffix = query.eventId ? `-event-${query.eventId.slice(0, 8)}` : "";
    return {
      filename: `lpe-${key}-${range.from}-to-${range.to}${suffix}.csv`,
      rows,
      stream: Readable.from(this.lines(spec, where, exportContext)),
    } satisfies PreparedExport;
  }

  private isGlobal(filter: ScopeFilter): boolean {
    return filter.allow.global && !filter.deny.global;
  }

  /** The scope filters that apply to the rows (FORBIDDEN when the area's read access is missing). */
  private assertAccess(
    principal: Principal,
    spec: ExportSpec,
    exportScope: ScopeFilter,
    readScope: ScopeFilter,
  ) {
    switch (spec.access) {
      case "event":
        return [exportScope, readScope];
      case "finance":
        this.reports.assertFinance(principal);
        return [exportScope, readScope];
      case "global":
        this.reports.assertGlobal(principal, spec.title);
        break;
      case "staffActivity":
        this.reports.assertStaffActivity(principal);
        break;
    }
    if (!this.isGlobal(exportScope)) {
      throw new ApiException(ErrorCode.FORBIDDEN, {
        message: `${spec.title} exports need reports.export at GLOBAL scope.`,
      });
    }
    return [exportScope, readScope];
  }

  private where(
    spec: ExportSpec,
    range: ReportRange,
    scopes: readonly ScopeFilter[],
    eventId?: string,
  ): Prisma.Sql {
    const rangeColumn = `x.${spec.rangeColumn}`;
    const parts: Prisma.Sql[] = [
      spec.rangeType === "date"
        ? Prisma.sql`${col(rangeColumn)} >= ${range.from}::date AND ${col(rangeColumn)} <= ${range.to}::date`
        : withinSql(rangeColumn, range.start, range.end),
    ];
    if (spec.access === "event" || spec.access === "finance") {
      for (const scope of scopes) parts.push(eventScopeSql(scope, "x.city_id", "x.event_id"));
      parts.push(eventFilterSql(eventId, "x.event_id"));
    }
    return Prisma.join(parts, " AND ");
  }

  private async *lines(spec: ExportSpec, where: Prisma.Sql, context: ExportContext): AsyncGenerator<string> {
    yield `\uFEFF${csvLine(spec.header(context))}`;
    const rangeColumn = col(`x.${spec.rangeColumn}`);
    const idColumn = col(`x.${spec.idColumn}`);
    const rangeType = Prisma.raw(spec.rangeType);
    const idType = Prisma.raw(spec.idType);
    let cursor: { at: string; id: string } | null = null;
    let sent = 0;
    while (sent < MAX_EXPORT_ROWS) {
      const after: Prisma.Sql = cursor
        ? Prisma.sql`AND (${rangeColumn}, ${idColumn}) > (${cursor.at}::${rangeType}, ${cursor.id}::${idType})`
        : Prisma.empty;
      const take = Math.min(EXPORT_BATCH, MAX_EXPORT_ROWS - sent);
      const rows = await this.gate.run(() =>
        this.prisma.client.$queryRaw<Row[]>(Prisma.sql`
        SELECT ${spec.select}, ${rangeColumn}::text AS "k_at", ${idColumn}::text AS "k_id"
        FROM ${spec.from} WHERE ${where} ${after}
        ORDER BY ${rangeColumn}, ${idColumn} LIMIT ${take}`),
      );
      if (rows.length === 0) return;
      if (spec === SPECS.events) await this.attachEventStats(rows, context.finance);
      yield rows.map((row) => csvLine(spec.row(row, context))).join("");
      sent += rows.length;
      if (rows.length < take) return;
      const last = rows[rows.length - 1]!;
      cursor = { at: String(last.k_at), id: String(last.k_id) };
    }
  }

  private async attachEventStats(rows: Row[], finance: boolean): Promise<void> {
    const stats = await this.reports.eventStats(
      rows.map((row) => row.event_id as string),
      finance,
    );
    for (const row of rows) row.stats = stats.get(row.event_id as string);
  }
}

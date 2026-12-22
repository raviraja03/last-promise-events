import { Injectable } from "@nestjs/common";

import type { Principal } from "../../common/auth/index.js";
import { ApiException, ErrorCode } from "../../common/http/index.js";
import { type PageQuery } from "../../common/pagination/index.js";
import { Prisma, PrismaService } from "../../infrastructure/prisma/index.js";
import { AuthzService, type ScopeFilter } from "../rbac/index.js";
import {
  fillDays,
  type RangeDefaults,
  type RangeQuery,
  type ReportRange,
  resolveRange,
} from "./report-range.js";
import { ReportGate } from "./report-gate.js";
import { eventFilterSql, eventScopeSql, istDaySql, num, ratio, withinSql } from "./report-sql.js";

type Row = Record<string, unknown>;

export const ORDER_STATUSES = [
  "PENDING_PAYMENT",
  "PAYMENT_FAILED",
  "CONFIRMED",
  "EXPIRED",
  "CANCELLED",
  "PAID_UNFULFILLABLE",
] as const;
export const ORDER_CHANNELS = ["WEB", "STAFF"] as const;
export const LEAD_STAGES = [
  "NEW",
  "CONTACTED",
  "QUALIFIED",
  "PROPOSAL",
  "NEGOTIATION",
  "WON",
  "LOST",
] as const;
const OPEN_LEAD_STAGES = ["NEW", "CONTACTED", "QUALIFIED", "PROPOSAL", "NEGOTIATION"] as const;
export const LEAD_SOURCES = [
  "WEBSITE",
  "PHONE",
  "EMAIL",
  "WHATSAPP",
  "WALK_IN",
  "REFERRAL",
  "SOCIAL",
  "EVENT",
  "OTHER",
] as const;
export const INCIDENT_SEVERITIES = ["LOW", "MEDIUM", "HIGH", "CRITICAL"] as const;
export const INCIDENT_STATUSES = ["OPEN", "INVESTIGATING", "RESOLVED", "CLOSED"] as const;
export const RECONCILIATION_KINDS = [
  "AMOUNT_MISMATCH",
  "UNFULFILLABLE_CAPTURE",
  "CAPTURE_ON_CLOSED_ORDER",
  "UNKNOWN_PROVIDER_ORDER",
] as const;

/** Events default to the last 30 days and the next 90 (most events are in the future). */
export const EVENT_RANGE_DEFAULTS: RangeDefaults = { pastDays: 30, futureDays: 90 };

/**
 * D28.2: facts the platform does not record yet. Reports name them instead of showing a zero, and no
 * net figure is derived until the founder and CA approve the accounting rules.
 */
export const NOT_RECORDED = {
  refunds: "Not recorded yet: there are no refunds until the refund policy is decided (D11).",
  gatewayFees: "Not recorded yet: gateway fees arrive with the real payment gateway (D6).",
  settlements: "Not recorded yet: provider settlement files arrive with the real payment gateway (D6).",
  netRevenue:
    "Not calculated: net revenue needs refunds, gateway fees and the GST treatment, which await D6 and D11 and the CA's review.",
  tax: "Recorded GST on bookings. Every booking total is provisional and GST is recorded as zero until D11 is decided.",
} as const;

export interface ReportAccess {
  /** reports.read at any scope: event, booking and dashboard figures within that scope. */
  readonly events: boolean;
  /** reports.read plus payments.read. */
  readonly finance: boolean;
  /** reports.read at GLOBAL scope. */
  readonly crm: boolean;
  /** reports.read at GLOBAL scope. */
  readonly operations: boolean;
  /** reports.read at GLOBAL scope plus audit.read. */
  readonly staffActivity: boolean;
  /** reports.export at any scope (each export also checks the read access above). */
  readonly export: boolean;
}

const isGlobal = (filter: ScopeFilter | undefined) => !!filter && filter.allow.global && !filter.deny.global;

/**
 * Reports and the dashboard (Phase 10, D28). Every figure is an aggregate computed in PostgreSQL over
 * the read-only report_* views (no contact details), filtered by date range (IST days, at most 366)
 * and by the caller's reports.read scope inside the query. Nothing is cached or pre-summarised, and
 * no transactional table is loaded into memory: queries return grouped rows only.
 */
@Injectable()
export class ReportsService {
  private readonly prisma: PrismaService;
  private readonly authz: AuthzService;
  private readonly gate: ReportGate;

  constructor(prisma: PrismaService, authz: AuthzService, gate: ReportGate) {
    this.prisma = prisma;
    this.authz = authz;
    this.gate = gate;
  }

  private rows<T = Row>(sql: Prisma.Sql): Promise<T[]> {
    return this.gate.run(() => this.prisma.client.$queryRaw<T[]>(sql));
  }

  private async one(sql: Prisma.Sql): Promise<Row> {
    return (await this.rows(sql))[0] ?? {};
  }

  // ── Access ─────────────────────────────────────────────────────────────────────────────────────────

  access(principal: Principal): ReportAccess {
    const read = this.authz.decide(principal, "reports.read");
    const global = read.allowed && isGlobal(read.filter);
    return {
      events: read.allowed,
      finance: read.allowed && this.authz.decide(principal, "payments.read").allowed,
      crm: global,
      operations: global,
      staffActivity: global && this.authz.decide(principal, "audit.read").allowed,
      export: this.authz.decide(principal, "reports.export").allowed,
    };
  }

  /** The event scope of reports.read (FORBIDDEN without it). */
  readScope(principal: Principal): ScopeFilter {
    return this.authz.scopeFilter(principal, "reports.read");
  }

  assertFinance(principal: Principal): void {
    if (!this.access(principal).finance) {
      throw new ApiException(ErrorCode.FORBIDDEN, { message: "Finance reports also need payments.read." });
    }
  }

  assertGlobal(principal: Principal, area: string): void {
    if (!isGlobal(this.readScope(principal))) {
      throw new ApiException(ErrorCode.FORBIDDEN, {
        message: `${area} reports need reports.read at GLOBAL scope: these records are not tied to an event.`,
      });
    }
  }

  assertStaffActivity(principal: Principal): void {
    this.assertGlobal(principal, "Staff activity");
    if (!this.authz.decide(principal, "audit.read").allowed) {
      throw new ApiException(ErrorCode.FORBIDDEN, { message: "Staff activity also needs audit.read." });
    }
  }

  /** A named event must exist and be in scope; otherwise 404 (its existence is not revealed). */
  async assertEvent(filters: readonly ScopeFilter[], eventId: string | undefined): Promise<void> {
    if (!eventId) return;
    const scope = Prisma.join(
      filters.map((filter) => eventScopeSql(filter)),
      " AND ",
    );
    const found = await this.rows(
      Prisma.sql`SELECT 1 FROM "report_event_inventory" WHERE "event_id" = ${eventId}::uuid AND ${scope}`,
    );
    if (found.length === 0) throw new ApiException(ErrorCode.NOT_FOUND);
  }

  /** Lists events in scope for the report filters (id, title, start), most recent first. */
  async eventOptions(principal: Principal) {
    const filter = this.readScope(principal);
    const rows = await this.rows(Prisma.sql`
      SELECT "event_id", "title", "city_name", "starts_at" FROM "report_event_inventory"
      WHERE ${eventScopeSql(filter)} AND "status" <> 'DRAFT'
      ORDER BY "starts_at" DESC LIMIT 200`);
    return rows.map((row) => ({
      id: row.event_id as string,
      title: row.title as string,
      cityName: row.city_name as string,
      startsAt: row.starts_at as Date,
    }));
  }

  // ── Events ─────────────────────────────────────────────────────────────────────────────────────────

  /**
   * Events starting in the range, one row each: inventory (from the ticket types' counters), orders,
   * tickets and attendance over each event's whole life. Gross captured appears only with finance access.
   */
  async events(principal: Principal, query: RangeQuery & PageQuery, now = new Date()) {
    const filter = this.readScope(principal);
    const range = resolveRange(query, now, EVENT_RANGE_DEFAULTS);
    await this.assertEvent([filter], query.eventId);
    const finance = this.access(principal).finance;
    const where = Prisma.sql`${withinSql("starts_at", range.start, range.end)} AND ${eventScopeSql(filter)} AND ${eventFilterSql(query.eventId)}`;
    const totals = await this.one(Prisma.sql`
      SELECT COUNT(*)::int AS "events", COALESCE(SUM("type_capacity"), 0)::bigint AS "capacity",
             COALESCE(SUM("sold_count"), 0)::bigint AS "sold", COALESCE(SUM("held_count"), 0)::bigint AS "held"
      FROM "report_event_inventory" WHERE ${where}`);
    const page = await this.rows(Prisma.sql`
      SELECT * FROM "report_event_inventory" WHERE ${where}
      ORDER BY "starts_at", "event_id" LIMIT ${query.pageSize} OFFSET ${(query.page - 1) * query.pageSize}`);
    const stats = await this.eventStats(
      page.map((row) => row.event_id as string),
      finance,
    );
    const ticketTotals = await this.one(Prisma.sql`
      SELECT COUNT(*)::int AS "issued",
             COUNT(*) FILTER (WHERE "status" = 'CHECKED_IN')::int AS "checked_in",
             COUNT(*) FILTER (WHERE "status" = 'CANCELLED')::int AS "cancelled"
      FROM "report_tickets"
      WHERE "event_id" IN (SELECT "event_id" FROM "report_event_inventory" WHERE ${where})`);
    const issued = num(ticketTotals.issued);
    const checkedIn = num(ticketTotals.checked_in);
    const ticketsCancelled = num(ticketTotals.cancelled);
    const capacity = num(totals.capacity);
    const sold = num(totals.sold);
    return {
      range: rangeOf(range),
      totals: {
        events: num(totals.events),
        capacity,
        sold,
        held: num(totals.held),
        sellThrough: ratio(sold, capacity),
        ticketsIssued: issued,
        ticketsCheckedIn: checkedIn,
        ticketsCancelled,
        attendanceRate: ratio(checkedIn, issued - ticketsCancelled),
      },
      items: page.map((row) => ({ ...eventRow(row), ...stats.get(row.event_id as string)! })),
      totalItems: num(totals.events),
      financeVisible: finance,
    };
  }

  /** Per-event order, ticket and (optionally) captured figures for a page of events, three grouped queries. */
  async eventStats(ids: readonly string[], finance: boolean) {
    const stats = new Map<string, EventStats>();
    for (const id of ids) stats.set(id, emptyStats(finance));
    if (ids.length === 0) return stats;
    const list = Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`));
    const [orders, tickets, payments] = await Promise.all([
      this.rows(Prisma.sql`
        SELECT "event_id",
               COUNT(*) FILTER (WHERE "status" = 'CONFIRMED')::int AS "confirmed",
               COALESCE(SUM("ticket_count") FILTER (WHERE "status" = 'CONFIRMED'), 0)::int AS "confirmed_tickets",
               COUNT(*) FILTER (WHERE "status" = 'CANCELLED')::int AS "cancelled",
               COUNT(*) FILTER (WHERE "status" = 'CANCELLED' AND "first_confirmed_at" IS NOT NULL)::int AS "cancelled_after",
               COUNT(*) FILTER (WHERE "status" = 'EXPIRED')::int AS "expired"
        FROM "report_ticket_orders" WHERE "event_id" IN (${list}) GROUP BY "event_id"`),
      this.rows(Prisma.sql`
        SELECT "event_id", COUNT(*)::int AS "issued",
               COUNT(*) FILTER (WHERE "status" = 'CHECKED_IN')::int AS "checked_in",
               COUNT(*) FILTER (WHERE "status" = 'CANCELLED')::int AS "cancelled"
        FROM "report_tickets" WHERE "event_id" IN (${list}) GROUP BY "event_id"`),
      finance
        ? this.rows(Prisma.sql`
            SELECT "event_id", COALESCE(SUM("amount_minor"), 0)::bigint AS "captured"
            FROM "report_payments" WHERE "status" = 'CAPTURED' AND "event_id" IN (${list}) GROUP BY "event_id"`)
        : Promise.resolve([] as Row[]),
    ]);
    for (const row of orders) {
      Object.assign(stats.get(row.event_id as string)!, {
        ordersConfirmed: num(row.confirmed),
        ticketsBooked: num(row.confirmed_tickets),
        ordersCancelled: num(row.cancelled),
        ordersCancelledAfterConfirmation: num(row.cancelled_after),
        ordersExpired: num(row.expired),
      });
    }
    for (const row of tickets) {
      const issued = num(row.issued);
      const cancelled = num(row.cancelled);
      Object.assign(stats.get(row.event_id as string)!, {
        ticketsIssued: issued,
        ticketsCheckedIn: num(row.checked_in),
        ticketsCancelled: cancelled,
        attendanceRate: ratio(num(row.checked_in), issued - cancelled),
      });
    }
    for (const row of payments) stats.get(row.event_id as string)!.grossCapturedMinor = num(row.captured);
    return stats;
  }

  // ── Bookings ───────────────────────────────────────────────────────────────────────────────────────

  /**
   * Orders created in the range (by status and channel, and how many reached confirmation), orders
   * confirmed and cancelled in the range, and a daily trend. Amounts are in the finance report.
   */
  async bookings(principal: Principal, query: RangeQuery, now = new Date()) {
    const filter = this.readScope(principal);
    const range = resolveRange(query, now);
    await this.assertEvent([filter], query.eventId);
    const scope = Prisma.sql`${eventScopeSql(filter)} AND ${eventFilterSql(query.eventId)}`;
    const [created, confirmed, cancelled, trend] = await Promise.all([
      this.rows(Prisma.sql`
        SELECT "status", "channel", COUNT(*)::int AS "orders", COALESCE(SUM("ticket_count"), 0)::int AS "tickets",
               COUNT(*) FILTER (WHERE "first_confirmed_at" IS NOT NULL)::int AS "reached"
        FROM "report_ticket_orders"
        WHERE ${withinSql("created_at", range.start, range.end)} AND ${scope}
        GROUP BY "status", "channel"`),
      this.one(Prisma.sql`
        SELECT COUNT(*)::int AS "orders", COALESCE(SUM("ticket_count"), 0)::int AS "tickets",
               COUNT(*) FILTER (WHERE "status" = 'CANCELLED')::int AS "cancelled_since"
        FROM "report_ticket_orders" WHERE ${confirmedWithin(range)} AND ${scope}`),
      this.one(Prisma.sql`
        SELECT COUNT(*)::int AS "orders", COALESCE(SUM("ticket_count"), 0)::int AS "tickets",
               COUNT(*) FILTER (WHERE "first_confirmed_at" IS NOT NULL)::int AS "after_confirmation"
        FROM "report_ticket_orders"
        WHERE "status" = 'CANCELLED' AND ${withinSql("cancelled_at", range.start, range.end)} AND ${scope}`),
      this.rows<{ day: string; created: number; confirmed: number; cancelled: number }>(Prisma.sql`
        SELECT "day", SUM("created")::int AS "created", SUM("confirmed")::int AS "confirmed",
               SUM("cancelled")::int AS "cancelled"
        FROM (
          SELECT ${istDaySql("created_at")} AS "day", COUNT(*) AS "created", 0 AS "confirmed", 0 AS "cancelled"
          FROM "report_ticket_orders" WHERE ${withinSql("created_at", range.start, range.end)} AND ${scope} GROUP BY 1
          UNION ALL
          SELECT ${istDaySql("first_confirmed_at")}, 0, COUNT(*), 0
          FROM "report_ticket_orders" WHERE ${confirmedWithin(range)} AND ${scope} GROUP BY 1
          UNION ALL
          SELECT ${istDaySql("cancelled_at")}, 0, 0, COUNT(*)
          FROM "report_ticket_orders"
          WHERE "status" = 'CANCELLED' AND ${withinSql("cancelled_at", range.start, range.end)} AND ${scope} GROUP BY 1
        ) x GROUP BY "day"`),
    ]);
    const createdOrders = created.reduce((sum, row) => sum + num(row.orders), 0);
    const reached = created.reduce((sum, row) => sum + num(row.reached), 0);
    const byStatus = ORDER_STATUSES.map((status) => {
      const rows = created.filter((row) => row.status === status);
      return {
        status,
        orders: rows.reduce((sum, row) => sum + num(row.orders), 0),
        tickets: rows.reduce((sum, row) => sum + num(row.tickets), 0),
      };
    });
    const byChannel = ORDER_CHANNELS.map((channel) => {
      const rows = created.filter((row) => row.channel === channel);
      const orders = rows.reduce((sum, row) => sum + num(row.orders), 0);
      const confirmedOrders = rows.reduce((sum, row) => sum + num(row.reached), 0);
      return {
        channel,
        orders,
        reachedConfirmation: confirmedOrders,
        conversionRate: ratio(confirmedOrders, orders),
      };
    });
    return {
      range: rangeOf(range),
      eventId: query.eventId ?? null,
      created: { orders: createdOrders, tickets: created.reduce((sum, row) => sum + num(row.tickets), 0) },
      conversion: {
        created: createdOrders,
        reachedConfirmation: reached,
        rate: ratio(reached, createdOrders),
      },
      byStatus,
      byChannel,
      confirmed: {
        orders: num(confirmed.orders),
        tickets: num(confirmed.tickets),
        cancelledSince: num(confirmed.cancelled_since),
      },
      cancellations: {
        orders: num(cancelled.orders),
        tickets: num(cancelled.tickets),
        afterConfirmation: num(cancelled.after_confirmation),
      },
      trend: fillDays(
        range.days,
        trend.map((row) => ({
          day: row.day,
          created: num(row.created),
          confirmed: num(row.confirmed),
          cancelled: num(row.cancelled),
        })),
        (day) => ({ day, created: 0, confirmed: 0, cancelled: 0 }),
      ),
    };
  }

  // ── Finance ────────────────────────────────────────────────────────────────────────────────────────

  /**
   * Recorded facts only (D28.2). Gross = captured payments by capture date. Collection compares
   * payments started in the range with those captured. Booking amounts are those recorded on orders
   * first confirmed in the range, including any cancelled since (no refunds exist; GST provisional). Refunds, gateway fees, settlements and net revenue are
   * named as not recorded. Reconciliation issues need GLOBAL scope (not every issue has an event).
   */
  async finance(principal: Principal, query: RangeQuery, now = new Date()) {
    const filter = this.readScope(principal);
    this.assertFinance(principal);
    const range = resolveRange(query, now);
    await this.assertEvent([filter], query.eventId);
    const scope = Prisma.sql`${eventScopeSql(filter)} AND ${eventFilterSql(query.eventId)}`;
    const showIssues = isGlobal(filter) && !query.eventId;
    const [captured, collection, amounts, trend, issues] = await Promise.all([
      this.rows(Prisma.sql`
        SELECT "order_status", COUNT(*)::int AS "payments", COALESCE(SUM("amount_minor"), 0)::bigint AS "amount"
        FROM "report_payments"
        WHERE "status" = 'CAPTURED' AND ${withinSql("captured_at", range.start, range.end)} AND ${scope}
        GROUP BY "order_status"`),
      this.one(Prisma.sql`
        SELECT COUNT(*)::int AS "started", COALESCE(SUM("amount_minor"), 0)::bigint AS "started_amount",
               COUNT(*) FILTER (WHERE "status" = 'CAPTURED')::int AS "captured",
               COALESCE(SUM("amount_minor") FILTER (WHERE "status" = 'CAPTURED'), 0)::bigint AS "captured_amount"
        FROM "report_payments" WHERE ${withinSql("created_at", range.start, range.end)} AND ${scope}`),
      this.one(Prisma.sql`
        SELECT COUNT(*)::int AS "orders", COALESCE(SUM("subtotal_minor"), 0)::bigint AS "subtotal",
               COALESCE(SUM("fee_minor"), 0)::bigint AS "fee", COALESCE(SUM("tax_minor"), 0)::bigint AS "tax",
               COALESCE(SUM("total_minor"), 0)::bigint AS "total",
               COUNT(*) FILTER (WHERE "pricing_provisional")::int AS "provisional",
               COUNT(*) FILTER (WHERE "total_minor" = 0)::int AS "free",
               COUNT(*) FILTER (WHERE "status" = 'CANCELLED')::int AS "cancelled_since"
        FROM "report_ticket_orders" WHERE ${confirmedWithin(range)} AND ${scope}`),
      this.rows<{ day: string; payments: number; amount: bigint }>(Prisma.sql`
        SELECT ${istDaySql("captured_at")} AS "day", COUNT(*)::int AS "payments",
               COALESCE(SUM("amount_minor"), 0)::bigint AS "amount"
        FROM "report_payments"
        WHERE "status" = 'CAPTURED' AND ${withinSql("captured_at", range.start, range.end)} AND ${scope}
        GROUP BY 1`),
      showIssues
        ? this.rows(Prisma.sql`
            SELECT "kind",
                   COUNT(*) FILTER (WHERE ${withinSql("detected_at", range.start, range.end)})::int AS "opened",
                   COUNT(*) FILTER (WHERE ${withinSql("resolved_at", range.start, range.end)})::int AS "resolved",
                   COUNT(*) FILTER (WHERE "status" = 'OPEN')::int AS "open_now",
                   COALESCE(SUM("amount_minor") FILTER (WHERE "status" = 'OPEN'), 0)::bigint AS "open_amount"
            FROM "report_reconciliation_issues"
            WHERE "status" = 'OPEN' OR ${withinSql("detected_at", range.start, range.end)}
               OR ${withinSql("resolved_at", range.start, range.end)}
            GROUP BY "kind"`)
        : Promise.resolve(null),
    ]);
    const grossPayments = captured.reduce((sum, row) => sum + num(row.payments), 0);
    const grossMinor = captured.reduce((sum, row) => sum + num(row.amount), 0);
    const onConfirmed = captured.find((row) => row.order_status === "CONFIRMED");
    return {
      range: rangeOf(range),
      eventId: query.eventId ?? null,
      currency: "INR",
      gross: { capturedPayments: grossPayments, capturedMinor: grossMinor },
      collection: {
        paymentsStarted: num(collection.started),
        startedMinor: num(collection.started_amount),
        paymentsCaptured: num(collection.captured),
        capturedMinor: num(collection.captured_amount),
        rate: ratio(num(collection.captured), num(collection.started)),
      },
      bookingAmounts: {
        ordersConfirmed: num(amounts.orders),
        freeOrders: num(amounts.free),
        subtotalMinor: num(amounts.subtotal),
        bookingFeeMinor: num(amounts.fee),
        taxMinor: num(amounts.tax),
        totalMinor: num(amounts.total),
        provisionalOrders: num(amounts.provisional),
        cancelledSince: num(amounts.cancelled_since),
        taxNote: NOT_RECORDED.tax,
      },
      settlementCheck: {
        capturedOnConfirmedOrdersMinor: num(onConfirmed?.amount),
        capturedOnConfirmedOrders: num(onConfirmed?.payments),
        capturedOnOtherOrders: captured
          .filter((row) => row.order_status !== "CONFIRMED")
          .map((row) => ({
            orderStatus: row.order_status as string,
            payments: num(row.payments),
            capturedMinor: num(row.amount),
          })),
        settlements: NOT_RECORDED.settlements,
      },
      reconciliation: issues
        ? RECONCILIATION_KINDS.map((kind) => {
            const row = issues.find((issue) => issue.kind === kind);
            return {
              kind,
              opened: num(row?.opened),
              resolved: num(row?.resolved),
              openNow: num(row?.open_now),
              openAmountMinor: num(row?.open_amount),
            };
          })
        : null,
      notRecorded: {
        refunds: NOT_RECORDED.refunds,
        gatewayFees: NOT_RECORDED.gatewayFees,
        netRevenue: NOT_RECORDED.netRevenue,
      },
      trend: fillDays(
        range.days,
        trend.map((row) => ({ day: row.day, payments: num(row.payments), capturedMinor: num(row.amount) })),
        (day) => ({ day, payments: 0, capturedMinor: 0 }),
      ),
    };
  }

  // ── CRM ────────────────────────────────────────────────────────────────────────────────────────────

  /**
   * Enquiries and leads created in the range (by source and stage, conversion and win rate), follow-ups
   * due in the range (on time, late, overdue), the open pipeline today, and per-executive figures.
   * The pipeline's budget is the estimate staff entered on each lead: not revenue.
   */
  async crm(principal: Principal, query: RangeQuery, now = new Date()) {
    this.assertGlobal(principal, "CRM");
    const range = resolveRange(query, now);
    const leadsIn = withinSql("created_at", range.start, range.end);
    const dueIn = withinSql("due_at", range.start, range.end);
    const [enquiries, leads, pipeline, followUps, executives] = await Promise.all([
      this.rows(Prisma.sql`
        SELECT "source", COUNT(*)::int AS "enquiries", COUNT("lead_id")::int AS "converted"
        FROM "report_enquiries" WHERE ${leadsIn} GROUP BY "source"`),
      this.rows(Prisma.sql`
        SELECT "source", "stage", COUNT(*)::int AS "leads",
               COUNT(*) FILTER (WHERE "assignee_id" IS NULL)::int AS "unassigned"
        FROM "report_crm_leads" WHERE ${leadsIn} GROUP BY "source", "stage"`),
      this.rows(Prisma.sql`
        SELECT "stage", COUNT(*)::int AS "leads", COUNT("budget_minor")::int AS "with_budget",
               COALESCE(SUM("budget_minor"), 0)::bigint AS "budget"
        FROM "report_crm_leads"
        WHERE "stage" IN (${Prisma.join([...OPEN_LEAD_STAGES])})
        GROUP BY "stage"`),
      this.one(Prisma.sql`
        SELECT ${followUpCounts(now)} FROM "report_follow_ups" WHERE ${dueIn}`),
      this.rows(Prisma.sql`
        WITH l AS (
          SELECT "assignee_id", COUNT(*)::int AS "leads",
                 COUNT(*) FILTER (WHERE "stage" = 'WON')::int AS "won",
                 COUNT(*) FILTER (WHERE "stage" = 'LOST')::int AS "lost"
          FROM "report_crm_leads" WHERE ${leadsIn} AND "assignee_id" IS NOT NULL GROUP BY "assignee_id"
        ), f AS (
          SELECT "assignee_id", ${followUpCounts(now)}
          FROM "report_follow_ups" WHERE ${dueIn} GROUP BY "assignee_id"
        )
        SELECT COALESCE(l."assignee_id", f."assignee_id") AS "staff_id", s."full_name",
               COALESCE(l."leads", 0) AS "leads", COALESCE(l."won", 0) AS "won", COALESCE(l."lost", 0) AS "lost",
               COALESCE(f."due", 0) AS "due", COALESCE(f."on_time", 0) AS "on_time", COALESCE(f."late", 0) AS "late",
               COALESCE(f."overdue", 0) AS "overdue", COALESCE(f."upcoming", 0) AS "upcoming",
               COALESCE(f."cancelled", 0) AS "cancelled"
        FROM l FULL JOIN f ON f."assignee_id" = l."assignee_id"
        LEFT JOIN "report_staff" s ON s."id" = COALESCE(l."assignee_id", f."assignee_id")
        ORDER BY COALESCE(l."leads", 0) DESC, s."full_name"
        LIMIT 200`),
    ]);
    const totalEnquiries = enquiries.reduce((sum, row) => sum + num(row.enquiries), 0);
    const converted = enquiries.reduce((sum, row) => sum + num(row.converted), 0);
    const sum = (rows: Row[], key: string) => rows.reduce((total, row) => total + num(row[key]), 0);
    const won = sum(
      leads.filter((row) => row.stage === "WON"),
      "leads",
    );
    const lost = sum(
      leads.filter((row) => row.stage === "LOST"),
      "leads",
    );
    const totalLeads = sum(leads, "leads");
    const sources = [...new Set([...LEAD_SOURCES, ...enquiries.map((row) => row.source as string)])];
    return {
      range: rangeOf(range),
      enquiries: {
        total: totalEnquiries,
        convertedToLead: converted,
        conversionRate: ratio(converted, totalEnquiries),
        bySource: sources
          .map((source) => {
            const row = enquiries.find((item) => item.source === source);
            return { source, enquiries: num(row?.enquiries), convertedToLead: num(row?.converted) };
          })
          .filter((row) => row.enquiries > 0),
      },
      leads: {
        total: totalLeads,
        unassigned: sum(leads, "unassigned"),
        won,
        lost,
        open: totalLeads - won - lost,
        winRate: ratio(won, won + lost),
        byStage: LEAD_STAGES.map((stage) => ({
          stage,
          leads: sum(
            leads.filter((row) => row.stage === stage),
            "leads",
          ),
        })),
        bySource: LEAD_SOURCES.map((source) => {
          const rows = leads.filter((row) => row.source === source);
          const sourceWon = sum(
            rows.filter((row) => row.stage === "WON"),
            "leads",
          );
          const sourceLost = sum(
            rows.filter((row) => row.stage === "LOST"),
            "leads",
          );
          return {
            source,
            leads: sum(rows, "leads"),
            won: sourceWon,
            lost: sourceLost,
            winRate: ratio(sourceWon, sourceWon + sourceLost),
          };
        }).filter((row) => row.leads > 0),
      },
      pipeline: {
        note: "Open leads today, whatever their creation date. The budget is the estimate staff entered on each lead, not revenue.",
        stages: OPEN_LEAD_STAGES.map((stage) => {
          const row = pipeline.find((item) => item.stage === stage);
          return {
            stage,
            leads: num(row?.leads),
            leadsWithBudget: num(row?.with_budget),
            estimatedBudgetMinor: num(row?.budget),
          };
        }),
      },
      followUps: followUpFigures(followUps),
      executives: executives.map((row) => ({
        staffId: row.staff_id as string,
        name: (row.full_name as string | null) ?? "Former staff member",
        leads: num(row.leads),
        won: num(row.won),
        lost: num(row.lost),
        winRate: ratio(num(row.won), num(row.won) + num(row.lost)),
        followUps: followUpFigures(row),
      })),
    };
  }

  // ── Operations ─────────────────────────────────────────────────────────────────────────────────────

  /**
   * Tasks due in the range, project budgets against recorded expenses (projects starting in the range,
   * or created in it when they have no start date), expenses incurred in the range by category,
   * incidents that occurred in the range, and staff activity (with audit.read).
   */
  async operations(principal: Principal, query: RangeQuery & { budgetLimit?: number }, now = new Date()) {
    this.assertGlobal(principal, "Operations");
    const range = resolveRange(query, now);
    const staffActivity = this.access(principal).staffActivity;
    const projectsIn = Prisma.sql`(${withinSql("starts_at", range.start, range.end)}
      OR ("starts_at" IS NULL AND ${withinSql("created_at", range.start, range.end)}))`;
    const incidentsIn = withinSql("occurred_at", range.start, range.end);
    const limit = query.budgetLimit ?? 100;
    const [tasks, budgetTotals, budgets, expenses, incidents, resolution, openIncidents, activity, actions] =
      await Promise.all([
        this.one(Prisma.sql`
          SELECT COUNT(*)::int AS "due",
                 COUNT(*) FILTER (WHERE "status" = 'DONE' AND "completed_at" <= "due_at")::int AS "on_time",
                 COUNT(*) FILTER (WHERE "status" = 'DONE' AND ("completed_at" IS NULL OR "completed_at" > "due_at"))::int AS "late",
                 COUNT(*) FILTER (WHERE "status" IN ('TODO', 'IN_PROGRESS', 'BLOCKED') AND "due_at" < ${now})::int AS "overdue",
                 COUNT(*) FILTER (WHERE "status" IN ('TODO', 'IN_PROGRESS', 'BLOCKED') AND "due_at" >= ${now})::int AS "upcoming",
                 COUNT(*) FILTER (WHERE "status" = 'BLOCKED')::int AS "blocked",
                 COUNT(*) FILTER (WHERE "status" = 'CANCELLED')::int AS "cancelled"
          FROM "report_project_tasks" WHERE ${withinSql("due_at", range.start, range.end)}`),
        this.one(Prisma.sql`
          SELECT COUNT(*)::int AS "projects", COALESCE(SUM("budget_minor"), 0)::bigint AS "budget",
                 COALESCE(SUM("expenses_minor"), 0)::bigint AS "expenses",
                 COUNT(*) FILTER (WHERE "budget_minor" > 0 AND "expenses_minor" > "budget_minor")::int AS "over"
          FROM "report_project_budgets" WHERE ${projectsIn}`),
        this.rows(Prisma.sql`
          SELECT * FROM "report_project_budgets" WHERE ${projectsIn}
          ORDER BY "starts_at" NULLS LAST, "created_at", "project_id" LIMIT ${limit}`),
        this.rows(Prisma.sql`
          SELECT "category", COUNT(*)::int AS "expenses", COALESCE(SUM("amount_minor"), 0)::bigint AS "amount"
          FROM "report_project_expenses"
          WHERE "status" = 'RECORDED' AND "incurred_on" >= ${range.from}::date AND "incurred_on" <= ${range.to}::date
          GROUP BY "category" ORDER BY 3 DESC`),
        this.rows(Prisma.sql`
          SELECT "severity", "status", COUNT(*)::int AS "incidents"
          FROM "report_project_incidents" WHERE ${incidentsIn} GROUP BY "severity", "status"`),
        this.rows(Prisma.sql`
          SELECT "severity", COUNT(*)::int AS "resolved",
                 AVG(EXTRACT(EPOCH FROM ("resolved_at" - "occurred_at"))) / 3600 AS "hours"
          FROM "report_project_incidents" WHERE ${incidentsIn} AND "resolved_at" IS NOT NULL GROUP BY "severity"`),
        this.rows(Prisma.sql`
          SELECT "severity", COUNT(*)::int AS "incidents" FROM "report_project_incidents"
          WHERE "status" IN ('OPEN', 'INVESTIGATING') GROUP BY "severity"`),
        staffActivity
          ? this.rows(Prisma.sql`
              SELECT a."actor_staff_id", s."full_name", COUNT(*)::int AS "actions", MAX(a."occurred_at") AS "last_at"
              FROM "report_staff_activity" a LEFT JOIN "report_staff" s ON s."id" = a."actor_staff_id"
              WHERE ${withinSql("a.occurred_at", range.start, range.end)} AND a."actor_staff_id" IS NOT NULL
              GROUP BY a."actor_staff_id", s."full_name" ORDER BY 3 DESC, s."full_name" LIMIT 50`)
          : Promise.resolve(null),
        staffActivity
          ? this.rows(Prisma.sql`
              SELECT "action", COUNT(*)::int AS "actions" FROM "report_staff_activity"
              WHERE ${withinSql("occurred_at", range.start, range.end)}
              GROUP BY "action" ORDER BY 2 DESC, "action" LIMIT 15`)
          : Promise.resolve(null),
      ]);
    const due = num(tasks.due);
    const cancelled = num(tasks.cancelled);
    const done = num(tasks.on_time) + num(tasks.late);
    const budgetMinor = num(budgetTotals.budget);
    const expensesMinor = num(budgetTotals.expenses);
    const incidentTotal = incidents.reduce((sum, row) => sum + num(row.incidents), 0);
    return {
      range: rangeOf(range),
      tasks: {
        due,
        done,
        doneOnTime: num(tasks.on_time),
        doneLate: num(tasks.late),
        overdue: num(tasks.overdue),
        upcoming: num(tasks.upcoming),
        blocked: num(tasks.blocked),
        cancelled,
        completionRate: ratio(done, due - cancelled),
        onTimeRate: ratio(num(tasks.on_time), done),
        note: "Tasks with a due date in the range. Tasks without a due date are not counted.",
      },
      budgets: {
        projects: num(budgetTotals.projects),
        budgetMinor,
        expensesMinor,
        usedShare: ratio(expensesMinor, budgetMinor),
        overBudget: num(budgetTotals.over),
        note: "Budget = the project's budget-line estimates; expenses = recorded (non-void) expenses on the project, whatever their date.",
        items: budgets.map((row) => ({
          projectId: row.project_id as string,
          name: row.name as string,
          status: row.status as string,
          startsAt: (row.starts_at as Date | null) ?? null,
          budgetMinor: num(row.budget_minor),
          expensesMinor: num(row.expenses_minor),
          expenseCount: num(row.expense_count),
          usedShare: ratio(num(row.expenses_minor), num(row.budget_minor)),
        })),
        truncated: num(budgetTotals.projects) > budgets.length,
      },
      expenses: {
        totalMinor: expenses.reduce((sum, row) => sum + num(row.amount), 0),
        count: expenses.reduce((sum, row) => sum + num(row.expenses), 0),
        byCategory: expenses.map((row) => ({
          category: row.category as string,
          expenses: num(row.expenses),
          amountMinor: num(row.amount),
        })),
        note: "Recorded (non-void) expenses incurred in the range.",
      },
      incidents: {
        total: incidentTotal,
        bySeverity: INCIDENT_SEVERITIES.map((severity) => {
          const rows = incidents.filter((row) => row.severity === severity);
          const resolved = resolution.find((row) => row.severity === severity);
          return {
            severity,
            incidents: rows.reduce((sum, row) => sum + num(row.incidents), 0),
            byStatus: INCIDENT_STATUSES.map((status) => ({
              status,
              incidents: num(rows.find((row) => row.status === status)?.incidents),
            })),
            meanHoursToResolve:
              resolved?.hours === null || resolved?.hours === undefined
                ? null
                : Math.round(num(resolved.hours) * 10) / 10,
            openNow: num(openIncidents.find((row) => row.severity === severity)?.incidents),
          };
        }),
      },
      staffActivity:
        activity && actions
          ? {
              staff: activity.map((row) => ({
                staffId: row.actor_staff_id as string,
                name: (row.full_name as string | null) ?? "Former staff member",
                actions: num(row.actions),
                lastAt: row.last_at as Date,
              })),
              topActions: actions.map((row) => ({ action: row.action as string, count: num(row.actions) })),
            }
          : null,
    };
  }

  // ── Dashboard ──────────────────────────────────────────────────────────────────────────────────────

  /** KPI cards and charts for the sections the caller may see; the others are null. */
  async dashboard(principal: Principal, query: RangeQuery, now = new Date()) {
    const access = this.access(principal);
    if (!access.events) throw new ApiException(ErrorCode.FORBIDDEN);
    const range = resolveRange(query, now);
    const [bookings, finance, crm, operations] = await Promise.all([
      this.bookings(principal, query, now),
      access.finance ? this.finance(principal, query, now) : Promise.resolve(null),
      access.crm ? this.crm(principal, { from: query.from, to: query.to }, now) : Promise.resolve(null),
      access.operations
        ? this.operations(principal, { from: query.from, to: query.to, budgetLimit: 0 }, now)
        : Promise.resolve(null),
    ]);
    return {
      range: rangeOf(range),
      eventId: query.eventId ?? null,
      access,
      bookings: {
        ordersCreated: bookings.created.orders,
        ordersConfirmed: bookings.confirmed.orders,
        ticketsBooked: bookings.confirmed.tickets,
        conversionRate: bookings.conversion.rate,
        cancellations: bookings.cancellations.orders,
        trend: bookings.trend,
      },
      finance: finance && {
        capturedMinor: finance.gross.capturedMinor,
        capturedPayments: finance.gross.capturedPayments,
        collectionRate: finance.collection.rate,
        openReconciliationIssues: finance.reconciliation?.reduce((sum, row) => sum + row.openNow, 0) ?? null,
        trend: finance.trend,
      },
      crm: crm && {
        eventFilterApplies: false,
        enquiries: crm.enquiries.total,
        newLeads: crm.leads.total,
        winRate: crm.leads.winRate,
        overdueFollowUps: crm.followUps.overdue,
        pipeline: crm.pipeline.stages,
      },
      operations: operations && {
        eventFilterApplies: false,
        tasksDue: operations.tasks.due,
        tasksOverdue: operations.tasks.overdue,
        completionRate: operations.tasks.completionRate,
        incidents: operations.incidents.total,
        openIncidents: operations.incidents.bySeverity.reduce((sum, row) => sum + row.openNow, 0),
        budgetMinor: operations.budgets.budgetMinor,
        expensesMinor: operations.budgets.expensesMinor,
      },
    };
  }
}

// ── Helpers ────────────────────────────────────────────────────────────────────────────────────────

interface EventStats {
  ordersConfirmed: number;
  ticketsBooked: number;
  ordersCancelled: number;
  ordersCancelledAfterConfirmation: number;
  ordersExpired: number;
  ticketsIssued: number;
  ticketsCheckedIn: number;
  ticketsCancelled: number;
  attendanceRate: number | null;
  grossCapturedMinor: number | null;
}

function emptyStats(finance: boolean): EventStats {
  return {
    ordersConfirmed: 0,
    ticketsBooked: 0,
    ordersCancelled: 0,
    ordersCancelledAfterConfirmation: 0,
    ordersExpired: 0,
    ticketsIssued: 0,
    ticketsCheckedIn: 0,
    ticketsCancelled: 0,
    attendanceRate: null,
    grossCapturedMinor: finance ? 0 : null,
  };
}

export function eventRow(row: Row) {
  const capacity = num(row.type_capacity);
  const sold = num(row.sold_count);
  return {
    eventId: row.event_id as string,
    title: row.title as string,
    slug: row.slug as string,
    cityId: row.city_id as string,
    cityName: row.city_name as string,
    status: row.status as string,
    startsAt: row.starts_at as Date,
    eventCapacity: row.event_capacity === null ? null : num(row.event_capacity),
    capacity,
    sold,
    held: num(row.held_count),
    available: Math.max(capacity - sold - num(row.held_count), 0),
    sellThrough: ratio(sold, capacity),
  };
}

/**
 * Orders first confirmed in the range, including those cancelled since (cancelling clears confirmed_at;
 * the view keeps first_confirmed_at). The cancelled_at bound keeps the second branch on an index:
 * an order is always cancelled after it was confirmed.
 */
function confirmedWithin(range: ReportRange): Prisma.Sql {
  return Prisma.sql`(${withinSql("confirmed_at", range.start, range.end)}
    OR ("status" = 'CANCELLED' AND "cancelled_at" >= ${range.start}
        AND ${withinSql("first_confirmed_at", range.start, range.end)}))`;
}

function rangeOf(range: ReportRange) {
  return { from: range.from, to: range.to, days: range.days.length, timezone: "Asia/Kolkata" };
}

/** Follow-up counters, shared by the totals and the per-executive rows. */
function followUpCounts(now: Date): Prisma.Sql {
  return Prisma.sql`
    COUNT(*)::int AS "due",
    COUNT(*) FILTER (WHERE "status" = 'DONE' AND "completed_at" <= "due_at")::int AS "on_time",
    COUNT(*) FILTER (WHERE "status" = 'DONE' AND ("completed_at" IS NULL OR "completed_at" > "due_at"))::int AS "late",
    COUNT(*) FILTER (WHERE "status" = 'OPEN' AND "due_at" < ${now})::int AS "overdue",
    COUNT(*) FILTER (WHERE "status" = 'OPEN' AND "due_at" >= ${now})::int AS "upcoming",
    COUNT(*) FILTER (WHERE "status" = 'CANCELLED')::int AS "cancelled"`;
}

function followUpFigures(row: Row) {
  const onTime = num(row.on_time);
  const late = num(row.late);
  return {
    due: num(row.due),
    doneOnTime: onTime,
    doneLate: late,
    overdue: num(row.overdue),
    upcoming: num(row.upcoming),
    cancelled: num(row.cancelled),
    onTimeRate: ratio(onTime, onTime + late + num(row.overdue)),
  };
}

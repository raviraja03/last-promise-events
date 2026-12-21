import { Injectable } from "@nestjs/common";

import type { Principal, RequestContext } from "../../common/auth/index.js";
import { ApiException, ErrorCode, invalidTransition, isUniqueViolation } from "../../common/http/index.js";
import { type PageQuery, pageWindow } from "../../common/pagination/index.js";
import { type Prisma, PrismaService } from "../../infrastructure/prisma/index.js";
import { AuditService } from "../audit/index.js";
import { type EventSummary, eventScopeWhere, TicketInventoryService } from "../events/index.js";
import { AuthzService } from "../rbac/index.js";
import { StaffAccountsService } from "../users/index.js";
import {
  type CheckInMethod,
  type CheckInResult,
  CHECK_IN_OPENS_BEFORE_MS,
  gateState,
  TICKET_NUMBER_PATTERN,
} from "./ticket-rules.js";
import { TicketTokens } from "./ticket-tokens.js";

export interface CheckInLogQuery extends PageQuery {
  result?: CheckInResult[];
  staffId?: string;
}

const MESSAGES: Record<CheckInResult, string> = {
  ADMITTED: "Admit.",
  DUPLICATE: "Already checked in. Do not admit.",
  CANCELLED: "This ticket was cancelled. Do not admit.",
  WRONG_EVENT: "This ticket is for another event. Do not admit.",
  NOT_OPEN: "Check-in has not opened for this event yet.",
  CLOSED: "Check-in for this event is closed.",
  INVALID: "Not a valid ticket. Do not admit.",
};

type TicketRow = Prisma.TicketGetPayload<object>;

/**
 * Gate check-in (Phase 8, D26): staff phones in the admin panel, online only, no offline mode. Every scan
 * or typed ticket number is checked against the live database and logged, admitted or refused. A ticket
 * is admitted by one conditional UPDATE (VALID → CHECKED_IN), backed by a partial unique index on the log,
 * so two gates scanning the same code at once admit it exactly once (RISK-QR02). Staff act only for events
 * in their checkin.* scope (RISK-QR03).
 */
@Injectable()
export class CheckInService {
  private readonly prisma: PrismaService;
  private readonly tokens: TicketTokens;
  private readonly inventory: TicketInventoryService;
  private readonly authz: AuthzService;
  private readonly audit: AuditService;
  private readonly staff: StaffAccountsService;

  constructor(
    prisma: PrismaService,
    tokens: TicketTokens,
    inventory: TicketInventoryService,
    authz: AuthzService,
    audit: AuditService,
    staff: StaffAccountsService,
  ) {
    this.prisma = prisma;
    this.tokens = tokens;
    this.inventory = inventory;
    this.authz = authz;
    this.audit = audit;
    this.staff = staff;
  }

  /** The event, if the caller holds `permission` for it (404 otherwise: its existence is not revealed). */
  private async scopedEvent(
    principal: Principal,
    eventId: string,
    permission: string,
  ): Promise<EventSummary> {
    const event = (await this.inventory.summaries([eventId])).get(eventId);
    if (!event) throw new ApiException(ErrorCode.NOT_FOUND);
    this.authz.assertScope(principal, permission, { cityId: event.cityId, eventId: event.id });
    return event;
  }

  // ─── Gate ─────────────────────────────────────────────────────────────────────────────────────────

  async checkIn(principal: Principal, input: { eventId: string; code: string; method: CheckInMethod }) {
    const event = await this.scopedEvent(principal, input.eventId, "checkin.scan");
    const now = new Date();
    const ticket = await this.resolve(input.code, input.method);

    const refuse = async (result: CheckInResult, row: TicketRow | null) => {
      await this.prisma.client.checkIn.create({
        data: {
          ticketId: row?.id ?? null,
          eventId: event.id,
          staffId: principal.id,
          result,
          method: input.method,
        },
      });
      return this.outcome(result, row && row.eventId === event.id ? row : null);
    };

    if (!ticket) return refuse("INVALID", null);
    // A ticket for another event: say so, but show nothing about it (the caller may have no scope there).
    if (ticket.eventId !== event.id) return refuse("WRONG_EVENT", ticket);
    if (ticket.status === "CANCELLED") return refuse("CANCELLED", ticket);
    const gate = gateState(event, now);
    if (gate !== "OPEN") return refuse(gate, ticket);
    if (ticket.status === "CHECKED_IN") return refuse("DUPLICATE", ticket);

    try {
      const admitted = await this.prisma.client.$transaction(async (tx) => {
        const changed = await tx.ticket.updateMany({
          where: { id: ticket.id, status: "VALID" },
          data: {
            status: "CHECKED_IN",
            checkedInAt: now,
            checkedInById: principal.id,
            version: { increment: 1 },
          },
        });
        if (changed.count !== 1) return null;
        await tx.checkIn.create({
          data: {
            ticketId: ticket.id,
            eventId: event.id,
            staffId: principal.id,
            result: "ADMITTED",
            method: input.method,
          },
        });
        return tx.ticket.findUniqueOrThrow({ where: { id: ticket.id } });
      });
      if (admitted) return this.outcome("ADMITTED", admitted);
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
    }
    // Another gate admitted it (or cancelled it) between our read and our update.
    const current = await this.prisma.client.ticket.findUniqueOrThrow({ where: { id: ticket.id } });
    return refuse(current.status === "CANCELLED" ? "CANCELLED" : "DUPLICATE", current);
  }

  private async resolve(code: string, method: CheckInMethod): Promise<TicketRow | null> {
    const text = code.trim();
    if (method === "MANUAL") {
      const number = text.toUpperCase();
      if (!TICKET_NUMBER_PATTERN.test(number)) return null;
      return this.prisma.client.ticket.findUnique({ where: { number } });
    }
    const token = this.tokens.tokenFromPayload(text);
    if (!token) return null;
    return this.prisma.client.ticket.findUnique({ where: { tokenHash: this.tokens.hashOf(token) } });
  }

  private async outcome(result: CheckInResult, row: TicketRow | null) {
    const names = await this.staff.namesOf([row?.checkedInById]);
    return {
      result,
      admit: result === "ADMITTED",
      message: MESSAGES[result],
      ticket: row
        ? {
            id: row.id,
            number: row.number,
            holderName: row.holderName,
            ticketTypeName: row.ticketTypeName,
            status: row.status,
            checkedInAt: row.checkedInAt,
            checkedInByName: row.checkedInById ? (names.get(row.checkedInById) ?? null) : null,
          }
        : null,
    };
  }

  /** Puts a ticket back to VALID after a mistaken admission (checkin.undo; audited). */
  async undo(principal: Principal, context: RequestContext, checkInId: string, reason: string) {
    const entry = await this.prisma.client.checkIn.findUnique({ where: { id: checkInId } });
    if (!entry) throw new ApiException(ErrorCode.NOT_FOUND);
    await this.scopedEvent(principal, entry.eventId, "checkin.undo");
    await this.prisma.client.$transaction(async (tx) => {
      const locked = await tx.checkIn.updateMany({
        where: { id: entry.id, result: "ADMITTED", undoneAt: null },
        data: { undoneAt: new Date(), undoneById: principal.id, undoReason: reason },
      });
      if (locked.count !== 1 || !entry.ticketId) throw invalidTransition(entry.result, "undo");
      const reverted = await tx.ticket.updateMany({
        where: { id: entry.ticketId, status: "CHECKED_IN" },
        data: { status: "VALID", checkedInAt: null, checkedInById: null, version: { increment: 1 } },
      });
      if (reverted.count !== 1) throw invalidTransition("CANCELLED", "undo");
      await this.audit.record(
        context,
        {
          action: "checkin.undone",
          targetType: "ticket",
          targetId: entry.ticketId,
          permissionKey: "checkin.undo",
          before: { status: "CHECKED_IN", checkInId: entry.id },
          after: { status: "VALID" },
          reason,
        },
        tx,
      );
    });
    return { undone: true };
  }

  // ─── Dashboards and reports ───────────────────────────────────────────────────────────────────────

  /** Events in scope whose gate is open or opens within a day, with live counts (scanner start page). */
  async gateEvents(principal: Principal) {
    const permission = principal.permissions.has("checkin.scan") ? "checkin.scan" : "checkin.read";
    const where = eventScopeWhere(this.authz.scopeFilter(principal, permission));
    const now = new Date();
    const events = await this.inventory.upcomingBookable(where, now);
    const soon = events.filter(
      (event) => event.startsAt.getTime() - CHECK_IN_OPENS_BEFORE_MS < now.getTime() + 86_400_000,
    );
    const counts = await this.counts(soon.map((event) => event.id));
    return soon.map((event) => ({
      id: event.id,
      title: event.title,
      startsAt: event.startsAt,
      endsAt: event.endsAt,
      timezone: event.timezone,
      gate: gateState(event, now),
      opensAt: new Date(event.startsAt.getTime() - CHECK_IN_OPENS_BEFORE_MS),
      ...(counts.get(event.id) ?? { issued: 0, checkedIn: 0 }),
    }));
  }

  /** Events in checkin.read scope that have tickets, latest first, with counts (reports start page). */
  async reportEvents(principal: Principal) {
    const scope = eventScopeWhere(this.authz.scopeFilter(principal, "checkin.read"));
    const inScope = Object.keys(scope).length > 0 ? await this.inventory.idsWhere(scope) : null;
    const withTickets = await this.prisma.client.ticket.groupBy({
      by: ["eventId"],
      where: inScope ? { eventId: { in: inScope } } : {},
    });
    const [events, counts] = await Promise.all([
      this.inventory.summaries(withTickets.map((row) => row.eventId)),
      this.counts(withTickets.map((row) => row.eventId)),
    ]);
    const now = new Date();
    return [...events.values()]
      .sort((a, b) => b.startsAt.getTime() - a.startsAt.getTime())
      .slice(0, 100)
      .map((event) => ({
        id: event.id,
        title: event.title,
        startsAt: event.startsAt,
        endsAt: event.endsAt,
        timezone: event.timezone,
        gate: gateState(event, now),
        ...(counts.get(event.id) ?? { issued: 0, checkedIn: 0 }),
      }));
  }

  private async counts(eventIds: string[]) {
    if (eventIds.length === 0) return new Map<string, { issued: number; checkedIn: number }>();
    const rows = await this.prisma.client.ticket.groupBy({
      by: ["eventId", "status"],
      where: { eventId: { in: eventIds } },
      _count: { _all: true },
    });
    const map = new Map<string, { issued: number; checkedIn: number }>();
    for (const row of rows) {
      const entry = map.get(row.eventId) ?? { issued: 0, checkedIn: 0 };
      if (row.status !== "CANCELLED") entry.issued += row._count._all;
      if (row.status === "CHECKED_IN") entry.checkedIn += row._count._all;
      map.set(row.eventId, entry);
    }
    return map;
  }

  /** The attendance report for one event: totals, by ticket type, by hour, refusals and staff. */
  async attendance(principal: Principal, eventId: string) {
    const event = await this.scopedEvent(principal, eventId, "checkin.read");
    const [byType, byResult, admissions, staffRows] = await Promise.all([
      this.prisma.client.ticket.groupBy({
        by: ["ticketTypeName", "status"],
        where: { eventId },
        _count: { _all: true },
      }),
      this.prisma.client.checkIn.groupBy({
        by: ["result"],
        where: { eventId, undoneAt: null },
        _count: { _all: true },
      }),
      this.prisma.client.ticket.findMany({
        where: { eventId, status: "CHECKED_IN" },
        select: { checkedInAt: true },
      }),
      this.prisma.client.checkIn.groupBy({
        by: ["staffId"],
        where: { eventId, result: "ADMITTED", undoneAt: null },
        _count: { _all: true },
      }),
    ]);
    const types = new Map<
      string,
      { ticketTypeName: string; issued: number; checkedIn: number; cancelled: number }
    >();
    for (const row of byType) {
      const entry = types.get(row.ticketTypeName) ?? {
        ticketTypeName: row.ticketTypeName,
        issued: 0,
        checkedIn: 0,
        cancelled: 0,
      };
      if (row.status === "CANCELLED") entry.cancelled += row._count._all;
      else entry.issued += row._count._all;
      if (row.status === "CHECKED_IN") entry.checkedIn += row._count._all;
      types.set(row.ticketTypeName, entry);
    }
    const hours = new Map<string, number>();
    for (const { checkedInAt } of admissions) {
      if (!checkedInAt) continue;
      const hour = new Date(Math.floor(checkedInAt.getTime() / 3_600_000) * 3_600_000).toISOString();
      hours.set(hour, (hours.get(hour) ?? 0) + 1);
    }
    const names = await this.staff.namesOf(staffRows.map((row) => row.staffId));
    const totals = [...types.values()].reduce(
      (sum, row) => ({
        issued: sum.issued + row.issued,
        checkedIn: sum.checkedIn + row.checkedIn,
        cancelled: sum.cancelled + row.cancelled,
      }),
      { issued: 0, checkedIn: 0, cancelled: 0 },
    );
    return {
      event: {
        id: event.id,
        title: event.title,
        startsAt: event.startsAt,
        endsAt: event.endsAt,
        timezone: event.timezone,
        gate: gateState(event, new Date()),
      },
      totals: { ...totals, notArrived: totals.issued - totals.checkedIn },
      byTicketType: [...types.values()].sort((a, b) => a.ticketTypeName.localeCompare(b.ticketTypeName)),
      byHour: [...hours.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([hour, count]) => ({ hour, count })),
      scans: Object.fromEntries(byResult.map((row) => [row.result, row._count._all])),
      byStaff: staffRows
        .map((row) => ({
          staffId: row.staffId,
          name: names.get(row.staffId) ?? null,
          admitted: row._count._all,
        }))
        .sort((a, b) => b.admitted - a.admitted),
    };
  }

  /** The check-in log for one event, newest first (every scan, admitted or refused). */
  async log(principal: Principal, eventId: string, query: CheckInLogQuery) {
    await this.scopedEvent(principal, eventId, "checkin.read");
    const where: Prisma.CheckInWhereInput = {
      eventId,
      ...(query.result?.length ? { result: { in: query.result } } : {}),
      ...(query.staffId ? { staffId: query.staffId } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.client.checkIn.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        include: {
          ticket: { select: { number: true, holderName: true, ticketTypeName: true, eventId: true } },
        },
        ...pageWindow(query),
      }),
      this.prisma.client.checkIn.count({ where }),
    ]);
    const names = await this.staff.namesOf(rows.flatMap((row) => [row.staffId, row.undoneById]));
    return {
      items: rows.map((row) => ({
        id: row.id,
        result: row.result,
        method: row.method,
        createdAt: row.createdAt,
        staffName: names.get(row.staffId) ?? null,
        // A ticket from another event is not described here: the caller may have no scope there.
        ticket:
          row.ticket && row.ticket.eventId === eventId
            ? {
                id: row.ticketId,
                number: row.ticket.number,
                holderName: row.ticket.holderName,
                ticketTypeName: row.ticket.ticketTypeName,
              }
            : null,
        undoneAt: row.undoneAt,
        undoneByName: row.undoneById ? (names.get(row.undoneById) ?? null) : null,
        undoReason: row.undoReason,
      })),
      total,
    };
  }
}

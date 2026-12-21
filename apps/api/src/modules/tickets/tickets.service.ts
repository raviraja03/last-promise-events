import { randomUUID } from "node:crypto";

import { Injectable } from "@nestjs/common";

import type { Principal, RequestContext } from "../../common/auth/index.js";
import { ApiException, ErrorCode, invalidTransition, staleVersion } from "../../common/http/index.js";
import { type PageQuery, pageWindow } from "../../common/pagination/index.js";
import { type Prisma, PrismaService, type PrismaTx } from "../../infrastructure/prisma/index.js";
import { AuditService } from "../audit/index.js";
import { type EventSummary, eventScopeWhere, TicketInventoryService } from "../events/index.js";
import { AuthzService } from "../rbac/index.js";
import { StaffAccountsService } from "../users/index.js";
import { ticketNumber, type TicketStatus } from "./ticket-rules.js";
import { renderQrSvg, TicketTokens } from "./ticket-tokens.js";

/** What a confirmed booking passes in to have its tickets issued (bookings never share its tables). */
export interface IssueInput {
  readonly orderId: string;
  readonly reference: string;
  readonly eventId: string;
  readonly holderName: string;
  readonly items: readonly { ticketTypeId: string; ticketTypeName: string; quantity: number }[];
}

export interface TicketListQuery extends PageQuery {
  q?: string;
  eventId?: string;
  status?: TicketStatus[];
  orderId?: string;
}

type TicketRow = Prisma.TicketGetPayload<object>;

function eventView(event: EventSummary | undefined) {
  return event
    ? {
        id: event.id,
        title: event.title,
        startsAt: event.startsAt,
        endsAt: event.endsAt,
        timezone: event.timezone,
      }
    : null;
}

export function ticketView(row: TicketRow) {
  return {
    id: row.id,
    number: row.number,
    orderId: row.orderId,
    orderReference: row.orderReference,
    eventId: row.eventId,
    ticketTypeId: row.ticketTypeId,
    ticketTypeName: row.ticketTypeName,
    holderName: row.holderName,
    status: row.status,
    issuedAt: row.issuedAt,
    checkedInAt: row.checkedInAt,
    checkedInById: row.checkedInById,
    cancelledAt: row.cancelledAt,
    cancelledById: row.cancelledById,
    cancelReason: row.cancelReason,
    reissued: row.tokenVersion > 1,
    version: row.version,
  };
}

/** The audit snapshot (never the token or its hash). */
const snapshot = (row: TicketRow) => ({
  number: row.number,
  status: row.status,
  tokenVersion: row.tokenVersion,
  version: row.version,
});

/**
 * Issued tickets (Phase 8, D26): one per seat of a confirmed booking, issued in the same transaction
 * that confirms it. Owned here; the bookings module calls `issueForOrder` and `voidForOrder` and never
 * touches the tickets table. No transfers (not approved). Cancelling voids the ticket only: no refund,
 * and the seat stays sold (D11).
 */
@Injectable()
export class TicketsService {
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

  // ─── Called by bookings, inside their transaction ────────────────────────────────────────────────

  /**
   * Issues one ticket per seat and returns them (for the ticket-delivery email). Idempotent: an order
   * that already has tickets gets none more, and the result is then empty.
   */
  async issueForOrder(tx: PrismaTx, input: IssueInput): Promise<{ id: string; number: string }[]> {
    if ((await tx.ticket.count({ where: { orderId: input.orderId } })) > 0) return [];
    const issued: { id: string; number: string }[] = [];
    let seat = 0;
    for (const item of input.items) {
      for (let n = 0; n < item.quantity; n += 1) {
        seat += 1;
        const id = randomUUID();
        const number = ticketNumber(input.reference, seat);
        issued.push({ id, number });
        await tx.ticket.create({
          data: {
            id,
            number,
            orderId: input.orderId,
            orderReference: input.reference,
            eventId: input.eventId,
            ticketTypeId: item.ticketTypeId,
            ticketTypeName: item.ticketTypeName,
            holderName: input.holderName,
            status: "VALID",
            tokenHash: this.tokens.hashFor(id, 1),
          },
        });
      }
    }
    return issued;
  }

  /**
   * Voids an order's unused tickets (the booking was cancelled). Returns how many were already used:
   * the caller refuses the cancellation when any were, and its transaction undoes this.
   */
  async voidForOrder(tx: PrismaTx, orderId: string, reason: string): Promise<{ used: number }> {
    const used = await tx.ticket.count({ where: { orderId, status: "CHECKED_IN" } });
    await tx.ticket.updateMany({
      where: { orderId, status: "VALID" },
      data: { status: "CANCELLED", cancelledAt: new Date(), cancelReason: reason, version: { increment: 1 } },
    });
    return { used };
  }

  /** Ticket numbers and statuses of one order, for the staff booking page. */
  async summaryForOrder(orderId: string) {
    const rows = await this.prisma.client.ticket.findMany({
      where: { orderId },
      orderBy: [{ number: "asc" }],
    });
    return rows.map((row) => ({
      id: row.id,
      number: row.number,
      ticketTypeName: row.ticketTypeName,
      status: row.status,
    }));
  }

  /** The buyer's tickets with their QR codes (the bookings module has already checked the access token). */
  async forBuyer(orderId: string) {
    const rows = await this.prisma.client.ticket.findMany({
      where: { orderId },
      orderBy: [{ number: "asc" }],
    });
    return rows.map((row) => ({
      number: row.number,
      ticketTypeName: row.ticketTypeName,
      holderName: row.holderName,
      status: row.status,
      checkedInAt: row.checkedInAt,
      qr: row.status === "CANCELLED" ? null : this.qrOf(row),
    }));
  }

  private qrOf(row: TicketRow) {
    const payload = this.tokens.payload(row.id, row.tokenVersion);
    return { payload, svg: renderQrSvg(payload) };
  }

  // ─── Staff ────────────────────────────────────────────────────────────────────────────────────────

  async list(principal: Principal, query: TicketListQuery) {
    const scope = eventScopeWhere(this.authz.scopeFilter(principal, "tickets.read"));
    const parts: Prisma.TicketWhereInput[] = [];
    if (Object.keys(scope).length > 0) parts.push({ eventId: { in: await this.inventory.idsWhere(scope) } });
    if (query.eventId) parts.push({ eventId: query.eventId });
    if (query.orderId) parts.push({ orderId: query.orderId });
    if (query.status?.length) parts.push({ status: { in: query.status } });
    if (query.q) {
      const q = query.q.trim();
      parts.push({
        OR: [
          { number: { startsWith: q.toUpperCase() } },
          { orderReference: { equals: q.toUpperCase() } },
          { holderName: { contains: q, mode: "insensitive" } },
        ],
      });
    }
    const where: Prisma.TicketWhereInput = { AND: parts };
    const [rows, total] = await Promise.all([
      this.prisma.client.ticket.findMany({
        where,
        orderBy: [{ issuedAt: "desc" }, { number: "asc" }],
        ...pageWindow(query),
      }),
      this.prisma.client.ticket.count({ where }),
    ]);
    const events = await this.inventory.summaries(rows.map((row) => row.eventId));
    return {
      items: rows.map((row) => ({ ...ticketView(row), event: eventView(events.get(row.eventId)) })),
      total,
    };
  }

  async detail(principal: Principal, id: string) {
    const { row, event } = await this.loadScoped(principal, id, "tickets.read");
    const checkIns = await this.prisma.client.checkIn.findMany({
      where: { ticketId: id },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    const names = await this.staff.namesOf([
      row.checkedInById,
      row.cancelledById,
      ...checkIns.flatMap((entry) => [entry.staffId, entry.undoneById]),
    ]);
    const name = (staffId: string | null) => (staffId ? (names.get(staffId) ?? null) : null);
    return {
      ...ticketView(row),
      event: eventView(event),
      checkedInByName: name(row.checkedInById),
      cancelledByName: name(row.cancelledById),
      checkIns: checkIns.map((entry) => ({
        id: entry.id,
        result: entry.result,
        method: entry.method,
        staffName: name(entry.staffId),
        createdAt: entry.createdAt,
        undoneAt: entry.undoneAt,
        undoneByName: name(entry.undoneById),
        undoReason: entry.undoReason,
      })),
    };
  }

  /** The QR code, for handing the ticket to the buyer by hand (tickets.qr.view; audited). */
  async qr(principal: Principal, context: RequestContext, id: string) {
    const { row } = await this.loadScoped(principal, id, "tickets.qr.view");
    if (row.status === "CANCELLED") throw invalidTransition(row.status, "show the QR code");
    await this.audit.record(context, {
      action: "ticket.qr_viewed",
      targetType: "ticket",
      targetId: row.id,
      permissionKey: "tickets.qr.view",
      after: { number: row.number },
    });
    return { number: row.number, ...this.qrOf(row) };
  }

  async cancel(
    principal: Principal,
    context: RequestContext,
    id: string,
    input: { reason: string; version: number },
  ) {
    await this.loadScoped(principal, id, "tickets.cancel");
    return this.change(context, id, input.version, "ticket.cancelled", input.reason, (row) => {
      if (row.status !== "VALID") throw invalidTransition(row.status, "cancel");
      return {
        status: "CANCELLED",
        cancelledAt: new Date(),
        cancelledById: principal.id,
        cancelReason: input.reason,
      };
    });
  }

  /** A new QR code for the same seat (lost or shared code): the old code stops working at once. */
  async reissue(
    principal: Principal,
    context: RequestContext,
    id: string,
    input: { reason: string; version: number },
  ) {
    await this.loadScoped(principal, id, "tickets.cancel");
    return this.change(context, id, input.version, "ticket.reissued", input.reason, (row) => {
      if (row.status !== "VALID") throw invalidTransition(row.status, "reissue");
      return {
        tokenVersion: row.tokenVersion + 1,
        tokenHash: this.tokens.hashFor(row.id, row.tokenVersion + 1),
      };
    });
  }

  private async change(
    context: RequestContext,
    id: string,
    version: number,
    action: string,
    reason: string,
    next: (row: TicketRow) => Prisma.TicketUpdateManyMutationInput,
  ) {
    const updated = await this.prisma.client.$transaction(async (tx) => {
      const row = await tx.ticket.findUniqueOrThrow({ where: { id } });
      if (row.version !== version) throw staleVersion();
      const data = next(row);
      const result = await tx.ticket.updateMany({
        where: { id, version },
        data: { ...data, version: { increment: 1 } },
      });
      if (result.count !== 1) throw staleVersion();
      const after = await tx.ticket.findUniqueOrThrow({ where: { id } });
      await this.audit.record(
        context,
        {
          action,
          targetType: "ticket",
          targetId: id,
          permissionKey: "tickets.cancel",
          before: snapshot(row),
          after: snapshot(after),
          reason,
        },
        tx,
      );
      return after;
    });
    return ticketView(updated);
  }

  async loadScoped(principal: Principal, id: string, permission: string) {
    const row = await this.prisma.client.ticket.findUnique({ where: { id } });
    if (!row) throw new ApiException(ErrorCode.NOT_FOUND);
    const event = (await this.inventory.summaries([row.eventId])).get(row.eventId);
    const resource = { cityId: event?.cityId ?? null, eventId: row.eventId };
    this.authz.assertScope(principal, "tickets.read", resource);
    if (permission !== "tickets.read") this.authz.assertScope(principal, permission, resource);
    return { row, event };
  }
}

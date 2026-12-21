import { Injectable } from "@nestjs/common";

import type { Principal, RequestContext } from "../../common/auth/index.js";
import { ApiException, ErrorCode, invalidFields, isCheckViolation } from "../../common/http/index.js";
import { PrismaService, type PrismaTx } from "../../infrastructure/prisma/index.js";
import { AuditService } from "../audit/index.js";
import { readinessProblems } from "./event-rules.js";
import { EventsService, ticketTypeView } from "./events.service.js";

export const TICKET_KINDS = ["GENERAL", "VIP", "EARLY_BIRD", "GROUP", "COMPLIMENTARY"] as const;
export type TicketKind = (typeof TICKET_KINDS)[number];

export interface TicketTypeFields {
  name: string;
  kind: TicketKind;
  description?: string | null;
  /** Paise (INR minor units). Fees and GST are not modelled yet (D11). */
  priceMinor: number;
  capacity: number;
  minPerOrder?: number;
  maxPerOrder?: number;
  salesStartAt?: Date | null;
  salesEndAt?: Date | null;
  sortOrder?: number;
  isActive?: boolean;
}

function auditable(row: { [key: string]: unknown }) {
  const { createdAt: _c, updatedAt: _u, ...rest } = row;
  return {
    ...rest,
    priceMinor: typeof rest.priceMinor === "bigint" ? Number(rest.priceMinor) : rest.priceMinor,
  };
}

/**
 * Ticket type configuration (EVT-06) and the pricing foundation. Owned by the events module for now:
 * the tickets module takes over inventory, holds and issued tickets with booking (D23). A price change
 * on a live event is high-risk (API plan §3.6): it needs tickets.manage and is audited with before/after.
 * Ticket types are deactivated, never deleted (orders will refer to them).
 */
@Injectable()
export class TicketTypesService {
  private readonly prisma: PrismaService;
  private readonly events: EventsService;
  private readonly audit: AuditService;

  constructor(prisma: PrismaService, events: EventsService, audit: AuditService) {
    this.prisma = prisma;
    this.events = events;
    this.audit = audit;
  }

  private validate(
    event: { capacity: number | null; endsAt: Date; status: string },
    next: Required<Pick<TicketTypeFields, "kind" | "priceMinor" | "capacity">> & {
      minPerOrder: number;
      maxPerOrder: number;
      salesStartAt: Date | null;
      salesEndAt: Date | null;
      isActive: boolean;
    },
    otherActiveTotal: number,
  ): void {
    const problems: Record<string, string> = {};
    if (next.kind === "COMPLIMENTARY" && next.priceMinor !== 0)
      problems.priceMinor = "Complimentary tickets are free.";
    if (next.maxPerOrder < next.minPerOrder) problems.maxPerOrder = "Must be at least the minimum per order.";
    if (next.maxPerOrder > next.capacity) problems.maxPerOrder = "Cannot exceed the quantity on sale.";
    if (next.salesStartAt && next.salesEndAt && next.salesEndAt <= next.salesStartAt) {
      problems.salesEndAt = "Sales must end after they start.";
    }
    if (next.salesEndAt && next.salesEndAt > event.endsAt)
      problems.salesEndAt = "Sales must end by the end of the event.";
    if (next.isActive && event.capacity !== null && otherActiveTotal + next.capacity > event.capacity) {
      problems.capacity = `Active ticket quantities would total ${otherActiveTotal + next.capacity}, over the event capacity of ${event.capacity}.`;
    }
    if (Object.keys(problems).length > 0) throw invalidFields(problems);
  }

  /** A live event must keep at least one active ticket type (publishing required one). */
  private assertStillPublishable(event: Parameters<typeof readinessProblems>[0] & { status: string }): void {
    if (event.status !== "PUBLISHED") return;
    const problems = readinessProblems(event, new Date()).filter(
      (problem) => problem.field === "ticketTypes",
    );
    if (problems.length > 0) {
      throw invalidFields({ ticketTypes: problems[0]!.message }, "A published event must stay complete.");
    }
  }

  async create(principal: Principal, context: RequestContext, eventId: string, input: TicketTypeFields) {
    return this.prisma.client.$transaction(async (tx) => {
      const event = await this.events.loadForTickets(tx, principal, eventId);
      const next = {
        ...input,
        minPerOrder: input.minPerOrder ?? 1,
        maxPerOrder: input.maxPerOrder ?? Math.min(10, input.capacity),
        salesStartAt: input.salesStartAt ?? null,
        salesEndAt: input.salesEndAt ?? null,
        isActive: input.isActive ?? true,
      };
      const otherActive = event.ticketTypes.filter((t) => t.isActive).reduce((sum, t) => sum + t.capacity, 0);
      this.validate(event, next, otherActive);
      const row = await tx.ticketType.create({
        data: {
          eventId,
          name: next.name,
          kind: next.kind,
          description: next.description ?? null,
          priceMinor: BigInt(next.priceMinor),
          capacity: next.capacity,
          minPerOrder: next.minPerOrder,
          maxPerOrder: next.maxPerOrder,
          salesStartAt: next.salesStartAt,
          salesEndAt: next.salesEndAt,
          sortOrder: next.sortOrder ?? event.ticketTypes.length,
          isActive: next.isActive,
        },
      });
      await this.audit.record(
        context,
        {
          action: "event.ticket_type_created",
          targetType: "event",
          targetId: eventId,
          permissionKey: "tickets.manage",
          after: auditable(row),
        },
        tx,
      );
      return ticketTypeView(row);
    });
  }

  async update(
    principal: Principal,
    context: RequestContext,
    eventId: string,
    ticketTypeId: string,
    input: Partial<TicketTypeFields>,
  ) {
    return this.prisma.client.$transaction(async (tx: PrismaTx) => {
      const event = await this.events.loadForTickets(tx, principal, eventId);
      const before = event.ticketTypes.find((ticket) => ticket.id === ticketTypeId);
      if (!before) throw new ApiException(ErrorCode.NOT_FOUND);
      const next = {
        kind: input.kind ?? (before.kind as TicketKind),
        priceMinor: input.priceMinor ?? Number(before.priceMinor),
        capacity: input.capacity ?? before.capacity,
        minPerOrder: input.minPerOrder ?? before.minPerOrder,
        maxPerOrder: input.maxPerOrder ?? before.maxPerOrder,
        salesStartAt: input.salesStartAt === undefined ? before.salesStartAt : input.salesStartAt,
        salesEndAt: input.salesEndAt === undefined ? before.salesEndAt : input.salesEndAt,
        isActive: input.isActive ?? before.isActive,
      };
      const otherActive = event.ticketTypes
        .filter((t) => t.isActive && t.id !== ticketTypeId)
        .reduce((sum, t) => sum + t.capacity, 0);
      this.validate(event, next, otherActive);
      const committed = before.heldCount + before.soldCount;
      if (next.capacity < committed) {
        throw invalidFields({
          capacity: `${committed} seats are already held or sold; the quantity cannot go below that.`,
        });
      }
      const { priceMinor, ...rest } = input;
      let row: Awaited<ReturnType<typeof tx.ticketType.update>>;
      try {
        row = await tx.ticketType.update({
          where: { id: ticketTypeId },
          data: { ...rest, ...(priceMinor !== undefined ? { priceMinor: BigInt(priceMinor) } : {}) },
        });
      } catch (error) {
        // A booking took seats between the read above and this write: the database CHECK refused it.
        if (isCheckViolation(error, "ticket_types_inventory_check")) {
          throw invalidFields({
            capacity: "Seats were booked meanwhile; the quantity cannot go below held + sold.",
          });
        }
        throw error;
      }
      this.assertStillPublishable({
        ...event,
        ticketTypes: event.ticketTypes.map((ticket) => (ticket.id === ticketTypeId ? row : ticket)),
      });
      const priceChanged = priceMinor !== undefined && BigInt(priceMinor) !== before.priceMinor;
      await this.audit.record(
        context,
        {
          action: priceChanged ? "event.ticket_price_changed" : "event.ticket_type_updated",
          targetType: "event",
          targetId: eventId,
          permissionKey: "tickets.manage",
          before: auditable(before),
          after: auditable(row),
        },
        tx,
      );
      return ticketTypeView(row);
    });
  }
}

import { Injectable } from "@nestjs/common";

import { ApiException, ErrorCode } from "../../common/http/index.js";
import { type Prisma, PrismaService, type PrismaTx } from "../../infrastructure/prisma/index.js";

/** Seats of one ticket type, as a booking holds, sells or returns them. */
export interface InventoryLine {
  readonly ticketTypeId: string;
  readonly quantity: number;
}

/** What a booking needs to know about an event and its ticket types, read inside its transaction. */
export interface BookableEvent {
  id: string;
  title: string;
  slug: string;
  status: string;
  cityId: string;
  timezone: string;
  startsAt: Date;
  endsAt: Date;
  ticketTypes: {
    id: string;
    name: string;
    kind: string;
    priceMinor: bigint;
    currency: string;
    capacity: number;
    heldCount: number;
    soldCount: number;
    minPerOrder: number;
    maxPerOrder: number;
    salesStartAt: Date | null;
    salesEndAt: Date | null;
    isActive: boolean;
  }[];
}

const TICKET_FIELDS = {
  id: true,
  name: true,
  kind: true,
  priceMinor: true,
  currency: true,
  capacity: true,
  heldCount: true,
  soldCount: true,
  minPerOrder: true,
  maxPerOrder: true,
  salesStartAt: true,
  salesEndAt: true,
  isActive: true,
} as const;

/** Ticket-type rows always change in ID order, so two bookings never wait on each other in a cycle. */
const ordered = (lines: readonly InventoryLine[]) =>
  [...lines].sort((a, b) => (a.ticketTypeId < b.ticketTypeId ? -1 : a.ticketTypeId > b.ticketTypeId ? 1 : 0));

/** An invariant the database guarantees was broken: a programming error, never a buyer's mistake. */
function integrityError(): ApiException {
  return new ApiException(ErrorCode.INTERNAL_ERROR, { message: "Inventory is inconsistent." });
}

/** The event fields a booking list or page shows. */
export interface EventSummary {
  id: string;
  title: string;
  slug: string;
  status: string;
  cityId: string;
  timezone: string;
  startsAt: Date;
  endsAt: Date;
}

const SUMMARY = {
  id: true,
  title: true,
  slug: true,
  status: true,
  cityId: true,
  timezone: true,
  startsAt: true,
  endsAt: true,
} as const;

/**
 * Seat inventory (ADR-009, D25). The counters live on `ticket_types` (held_count, sold_count) with
 * `CHECK (held + sold <= capacity)`, so the database itself refuses to oversell. Every change is one
 * conditional UPDATE inside the caller's transaction: READ COMMITTED is enough, no SERIALIZABLE and no
 * long row locks. Owned by the events module because it owns ticket types (D23.2); bookings call it.
 */
@Injectable()
export class TicketInventoryService {
  private readonly prisma: PrismaService;

  constructor(prisma: PrismaService) {
    this.prisma = prisma;
  }

  /** Events by ID, for booking lists and pages. */
  async summaries(ids: readonly string[], tx?: PrismaTx): Promise<Map<string, EventSummary>> {
    if (ids.length === 0) return new Map();
    const rows = await (tx ?? this.prisma.client).catalogueEvent.findMany({
      where: { id: { in: [...new Set(ids)] } },
      select: SUMMARY,
    });
    return new Map(rows.map((row) => [row.id, row]));
  }

  /** IDs of the events matching a scope filter (eventScopeWhere), for filtering bookings by event. */
  async idsWhere(where: Prisma.CatalogueEventWhereInput): Promise<string[]> {
    const rows = await this.prisma.client.catalogueEvent.findMany({ where, select: { id: true } });
    return rows.map((row) => row.id);
  }

  /** Published events that have not ended, with their ticket types, for staff booking forms. */
  async upcomingBookable(where: Prisma.CatalogueEventWhereInput, now: Date): Promise<BookableEvent[]> {
    return this.prisma.client.catalogueEvent.findMany({
      where: { AND: [where, { status: "PUBLISHED", endsAt: { gt: now } }] },
      orderBy: [{ startsAt: "asc" }, { id: "asc" }],
      take: 100,
      select: {
        ...SUMMARY,
        ticketTypes: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }], select: TICKET_FIELDS },
      },
    });
  }

  /** The event and its ticket types, for pricing and rule checks inside a booking transaction. */
  async bookable(tx: PrismaTx, eventId: string): Promise<BookableEvent | null> {
    return tx.catalogueEvent.findUnique({
      where: { id: eventId },
      select: {
        id: true,
        title: true,
        slug: true,
        status: true,
        cityId: true,
        timezone: true,
        startsAt: true,
        endsAt: true,
        ticketTypes: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }], select: TICKET_FIELDS },
      },
    });
  }

  /**
   * Holds seats for every line, or none: returns the first ticket type that lacks seats (the caller
   * then rolls back its transaction, which also undoes earlier lines).
   */
  async hold(tx: PrismaTx, lines: readonly InventoryLine[]): Promise<{ soldOut: string | null }> {
    for (const line of ordered(lines)) {
      const updated = await tx.$executeRaw`
        UPDATE ticket_types
           SET held_count = held_count + ${line.quantity}, updated_at = now()
         WHERE id = ${line.ticketTypeId}::uuid
           AND is_active
           AND capacity - sold_count - held_count >= ${line.quantity}`;
      if (updated !== 1) return { soldOut: line.ticketTypeId };
    }
    return { soldOut: null };
  }

  /** Returns held seats (expiry, cancellation). */
  async release(tx: PrismaTx, lines: readonly InventoryLine[]): Promise<void> {
    for (const line of ordered(lines)) {
      const updated = await tx.$executeRaw`
        UPDATE ticket_types
           SET held_count = held_count - ${line.quantity}, updated_at = now()
         WHERE id = ${line.ticketTypeId}::uuid AND held_count >= ${line.quantity}`;
      if (updated !== 1) throw integrityError();
    }
  }

  /** Turns held seats into sold seats (payment captured while the hold was active). */
  async convert(tx: PrismaTx, lines: readonly InventoryLine[]): Promise<void> {
    for (const line of ordered(lines)) {
      const updated = await tx.$executeRaw`
        UPDATE ticket_types
           SET held_count = held_count - ${line.quantity}, sold_count = sold_count + ${line.quantity},
               updated_at = now()
         WHERE id = ${line.ticketTypeId}::uuid AND held_count >= ${line.quantity}`;
      if (updated !== 1) throw integrityError();
    }
  }

  /**
   * Sells seats with no hold (a capture that arrived after the hold expired), all or none. It runs inside
   * the payment transaction, which must commit either way, so it locks and checks every row before
   * changing any instead of relying on a rollback. Ignores `is_active`: the buyer already paid for a type
   * that was on sale when they booked.
   */
  async sellWithoutHold(tx: PrismaTx, lines: readonly InventoryLine[]): Promise<boolean> {
    const sorted = ordered(lines);
    for (const line of sorted) {
      const rows = await tx.$queryRaw<{ free: number }[]>`
        SELECT (capacity - sold_count - held_count)::int AS free
          FROM ticket_types WHERE id = ${line.ticketTypeId}::uuid FOR UPDATE`;
      if ((rows[0]?.free ?? 0) < line.quantity) return false;
    }
    for (const line of sorted) {
      const updated = await tx.$executeRaw`
        UPDATE ticket_types
           SET sold_count = sold_count + ${line.quantity}, updated_at = now()
         WHERE id = ${line.ticketTypeId}::uuid
           AND capacity - sold_count - held_count >= ${line.quantity}`;
      if (updated !== 1) throw integrityError();
    }
    return true;
  }

  /** Returns sold seats (cancelling a free booking). */
  async unsell(tx: PrismaTx, lines: readonly InventoryLine[]): Promise<void> {
    for (const line of ordered(lines)) {
      const updated = await tx.$executeRaw`
        UPDATE ticket_types
           SET sold_count = sold_count - ${line.quantity}, updated_at = now()
         WHERE id = ${line.ticketTypeId}::uuid AND sold_count >= ${line.quantity}`;
      if (updated !== 1) throw integrityError();
    }
  }
}

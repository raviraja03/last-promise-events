import { Module } from "@nestjs/common";

/**
 * Tickets: issued tickets and check-ins.
 *
 * Phase 3 (now): module boundary only. No routes, providers or table access yet.
 * Ticket types and seat inventory are owned by the events module (D23.2, D25: TicketInventoryService);
 * bookings and holds by the bookings module (Phase 7).
 * Owns (future): tickets, check_ins.
 * Depends on (exported services only, ADR-004): events, bookings.
 */
@Module({})
export class TicketsModule {}

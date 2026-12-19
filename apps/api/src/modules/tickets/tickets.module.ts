import { Module } from "@nestjs/common";

/**
 * Tickets: Ticket types, inventory, issued tickets and check-ins.
 *
 * Phase 3 (now): module boundary only. No routes, providers or table access yet.
 * Built in: execution-plan Phase 5, 6.
 * Owns (future): ticket_types, ticket_inventory, tickets, check_ins.
 * Depends on (exported services only, ADR-004): events.
 */
@Module({})
export class TicketsModule {}

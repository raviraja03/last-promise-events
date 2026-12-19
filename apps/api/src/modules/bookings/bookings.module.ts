import { Module } from "@nestjs/common";

/**
 * Bookings: Orders, attendees and inventory holds; the order state machine (ADR-009).
 *
 * Phase 3 (now): module boundary only. No routes, providers or table access yet.
 * Built in: execution-plan Phase 5.
 * Owns (future): orders, order_items, attendees, inventory_holds, order_status_history.
 * Depends on (exported services only, ADR-004): tickets, payments (coupons and refunds join as sub-areas).
 */
@Module({})
export class BookingsModule {}

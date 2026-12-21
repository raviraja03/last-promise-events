import { Module } from "@nestjs/common";

import { AuditModule } from "../audit/index.js";
import { EventsModule } from "../events/index.js";
import { NotificationsModule } from "../notifications/index.js";
import { PaymentsModule } from "../payments/index.js";
import { RbacModule } from "../rbac/index.js";
import { TicketsModule } from "../tickets/index.js";
import { UsersModule } from "../users/index.js";
import { BookingsController, PublicBookingsController } from "./bookings.controller.js";
import { BookingsService } from "./bookings.service.js";

/**
 * Bookings: ticket orders, inventory holds and the order state machine (ADR-009, Phase 7, D25).
 *
 * Owns: ticket_orders, ticket_order_items, inventory_holds, ticket_order_status_history.
 * Depends on (exported services only, ADR-004): events (TicketInventoryService: seats on ticket_types),
 * payments (checkout, and the PaymentOutcomes registry it calls on a verified capture or failure),
 * tickets (issued in the transaction that confirms a booking, voided when a free booking is cancelled; D26).
 * notifications (booking, payment, ticket-delivery and cancellation e-mails queued in the same transaction; D27).
 * Later: customer accounts (D8), refunds and coupons (D11).
 */
@Module({
  imports: [
    AuditModule,
    EventsModule,
    NotificationsModule,
    PaymentsModule,
    RbacModule,
    TicketsModule,
    UsersModule,
  ],
  controllers: [PublicBookingsController, BookingsController],
  providers: [BookingsService],
  exports: [BookingsService],
})
export class BookingsModule {}

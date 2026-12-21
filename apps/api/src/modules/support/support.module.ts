import { Module } from "@nestjs/common";

import { AuditModule } from "../audit/index.js";
import { BookingsModule } from "../bookings/index.js";
import { NotificationsModule } from "../notifications/index.js";
import { RbacModule } from "../rbac/index.js";
import { UsersModule } from "../users/index.js";
import { PublicSupportController, SupportController } from "./support.controller.js";
import { SupportService } from "./support.service.js";

/**
 * Support: customer support tickets (Phase 9, D27).
 *
 * Owns: support_tickets, support_ticket_messages, support_ticket_history.
 * Depends on (exported services only, ADR-004): bookings (a buyer's request from their booking link;
 * staff link a booking by reference), notifications (acknowledgement, reply, resolution and escalation
 * e-mails), rbac, audit, users.
 * Later: event reviews and moderation reports (not in Release 1's approved scope), SLA timers (when
 * the founder sets targets).
 */
@Module({
  imports: [AuditModule, BookingsModule, NotificationsModule, RbacModule, UsersModule],
  controllers: [PublicSupportController, SupportController],
  providers: [SupportService],
  exports: [SupportService],
})
export class SupportModule {}

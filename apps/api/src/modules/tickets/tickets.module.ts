import { Module } from "@nestjs/common";

import { AuditModule } from "../audit/index.js";
import { EventsModule } from "../events/index.js";
import { NotificationsModule } from "../notifications/index.js";
import { RbacModule } from "../rbac/index.js";
import { UsersModule } from "../users/index.js";
import { CheckInService } from "./check-in.service.js";
import { TicketAttachments } from "./ticket-attachments.js";
import { TicketTokens } from "./ticket-tokens.js";
import { CheckInController, TicketsController } from "./tickets.controller.js";
import { TicketsService } from "./tickets.service.js";

/**
 * Tickets: issued tickets, QR codes and gate check-in (Phase 8, D26).
 *
 * Owns: tickets, check_ins. Ticket types and seat counts are owned by the events module (D23.2, D25);
 * bookings call `TicketsService.issueForOrder` / `voidForOrder` inside their own transactions.
 * Depends on (exported services only, ADR-004): events, rbac, audit, users, notifications (registers the
 * "ticket-qr" e-mail attachment; D27). Never imports bookings.
 * Online only: no offline check-in (D26, ADR-003). No transfers (not approved).
 */
@Module({
  imports: [AuditModule, EventsModule, NotificationsModule, RbacModule, UsersModule],
  controllers: [TicketsController, CheckInController],
  providers: [TicketTokens, TicketsService, CheckInService, TicketAttachments],
  exports: [TicketsService],
})
export class TicketsModule {}

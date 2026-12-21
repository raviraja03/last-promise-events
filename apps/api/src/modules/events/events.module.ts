import { Module } from "@nestjs/common";

import { AuditModule } from "../audit/index.js";
import { CatalogueModule } from "../catalogue/index.js";
import { MediaModule } from "../media/index.js";
import { RbacModule } from "../rbac/index.js";
import { EventsController, PublicEventsController } from "./events.controller.js";
import { EventsService } from "./events.service.js";
import { PublicEventsService } from "./public-events.service.js";
import { TicketInventoryService } from "./ticket-inventory.service.js";
import { TicketTypesService } from "./ticket-types.service.js";

/**
 * Events: the curated catalogue (Phase 5, D23): events, schedules, gallery, tags, status history, the
 * publishing workflow and ticket type configuration (the tickets module takes over inventory, holds
 * and issued tickets with booking). The marketplace `events` table is untouched (D2).
 * Owns: catalogue_events, event_schedules, event_media, event_tag_links, event_status_history, ticket_types
 * (including the seat counters that bookings change through TicketInventoryService, D25).
 * Depends on: audit, catalogue, media, rbac.
 */
@Module({
  imports: [AuditModule, CatalogueModule, MediaModule, RbacModule],
  controllers: [EventsController, PublicEventsController],
  providers: [EventsService, PublicEventsService, TicketTypesService, TicketInventoryService],
  exports: [EventsService, TicketInventoryService],
})
export class EventsModule {}

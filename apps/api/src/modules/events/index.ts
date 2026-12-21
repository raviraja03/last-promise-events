// Public API of the events module. Other modules import from here only (ADR-004).
export { EVENT_STATUSES, type EventStatus, readinessProblems, TRANSITIONS } from "./event-rules.js";
export { EventsModule } from "./events.module.js";
export { eventScopeWhere, EventsService } from "./events.service.js";
export { TICKET_KINDS } from "./ticket-types.service.js";
export {
  type BookableEvent,
  type EventSummary,
  type InventoryLine,
  TicketInventoryService,
} from "./ticket-inventory.service.js";

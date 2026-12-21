// Public API of the tickets module. Other modules import from here only (ADR-004).
export { CHECK_IN_RESULTS, TICKET_STATUSES, type TicketStatus } from "./ticket-rules.js";
export { TicketsModule } from "./tickets.module.js";
export { type IssueInput, TicketsService } from "./tickets.service.js";

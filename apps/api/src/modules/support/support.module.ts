import { Module } from "@nestjs/common";

/**
 * Support: Customer support tickets and messages; reviews and moderation reports.
 *
 * Phase 3 (now): module boundary only. No routes, providers or table access yet.
 * Built in: execution-plan Phase 9.
 * Owns (future): support_tickets, support_messages, event_reviews, moderation_reports.
 * Depends on (exported services only, ADR-004): users, bookings.
 */
@Module({})
export class SupportModule {}

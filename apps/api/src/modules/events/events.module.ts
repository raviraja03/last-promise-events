import { Module } from "@nestjs/common";

/**
 * Events: The curated event catalogue: events, schedules, media links, status history. The marketplace `events` table is untouched (D2).
 *
 * Phase 3 (now): module boundary only. No routes, providers or table access yet.
 * Built in: execution-plan Phase 4.
 * Owns (future): catalogue_events, event_schedules, event_media, event_status_history, event_tag_links.
 * Depends on (exported services only, ADR-004): catalogue, media, rbac.
 */
@Module({})
export class EventsModule {}

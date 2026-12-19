import { Module } from "@nestjs/common";

/**
 * Catalogue: Reference data: cities, categories, tags and venues.
 *
 * Phase 3 (now): module boundary only. No routes, providers or table access yet.
 * Built in: execution-plan Phase 4.
 * Owns (future): cities, event_categories, event_tags, venues.
 * Depends on (exported services only, ADR-004): media, rbac.
 */
@Module({})
export class CatalogueModule {}

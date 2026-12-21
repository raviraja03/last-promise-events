import { Module } from "@nestjs/common";

import { AuditModule } from "../audit/index.js";
import { CatalogueAdminController, CataloguePublicController } from "./catalogue.controller.js";
import { CatalogueService } from "./catalogue.service.js";

/**
 * Catalogue: reference data for events (Phase 5, D23): cities, two-level categories, tags and venues.
 * Owns: cities, event_categories, event_tags, venues.
 * Depends on: audit. Used by: events (CatalogueService.assertEventReferences, assertTags).
 */
@Module({
  imports: [AuditModule],
  controllers: [CatalogueAdminController, CataloguePublicController],
  providers: [CatalogueService],
  exports: [CatalogueService],
})
export class CatalogueModule {}

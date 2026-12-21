import { Module } from "@nestjs/common";

import { AuditModule } from "../audit/index.js";
import { MediaController, PublicMediaController } from "./media.controller.js";
import { MediaService } from "./media.service.js";

/**
 * Media: images for the catalogue and CMS (Phase 5, D23). Owns `media_files` (the marketplace
 * `media_assets` table is untouched, D2). Bytes go to object storage (infrastructure/storage).
 * Depends on: audit. Used by: events, cms (MediaService.assertExists, mediaView).
 */
@Module({
  imports: [AuditModule],
  controllers: [MediaController, PublicMediaController],
  providers: [MediaService],
  exports: [MediaService],
})
export class MediaModule {}

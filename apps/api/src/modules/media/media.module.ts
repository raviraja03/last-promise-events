import { Module } from "@nestjs/common";

/**
 * Media: Uploads, private and public object storage, signed URLs and image variants.
 *
 * Phase 3 (now): module boundary only. No routes, providers or table access yet.
 * Built in: execution-plan Phase 1, 4.
 * Owns (future): media_assets.
 * Depends on (exported services only, ADR-004): rbac.
 */
@Module({})
export class MediaModule {}

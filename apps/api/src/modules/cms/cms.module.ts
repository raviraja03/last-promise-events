import { Module } from "@nestjs/common";

import { AuditModule } from "../audit/index.js";
import { MediaModule } from "../media/index.js";
import {
  CmsBannersController,
  CmsFaqsController,
  CmsPagesController,
  CmsTestimonialsController,
  PublicCmsController,
} from "./cms.controller.js";
import { CmsService } from "./cms.service.js";
import { PublicCmsService } from "./public-cms.service.js";

/**
 * CMS (ADM-12, Phase 5, D23): pages, policies and blog posts (one page model), banners, FAQs and
 * testimonials, with a publish workflow and a read-only public API.
 * Owns: cms_pages, banners, faqs, testimonials. Depends on: audit, media.
 */
@Module({
  imports: [AuditModule, MediaModule],
  controllers: [
    CmsPagesController,
    CmsBannersController,
    CmsFaqsController,
    CmsTestimonialsController,
    PublicCmsController,
  ],
  providers: [CmsService, PublicCmsService],
})
export class CmsModule {}

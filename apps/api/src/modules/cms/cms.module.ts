import { Module } from "@nestjs/common";

/**
 * Cms: Website content: pages, banners, FAQs, testimonials and blog posts.
 *
 * Phase 3 (now): module boundary only. No routes, providers or table access yet.
 * Built in: execution-plan Phase 4.
 * Owns (future): cms_pages, banners, faqs, testimonials, blog_posts.
 * Depends on (exported services only, ADR-004): media, rbac.
 */
@Module({})
export class CmsModule {}

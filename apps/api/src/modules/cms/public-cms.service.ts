import { Injectable } from "@nestjs/common";
import { z } from "zod";

import { ApiException, ErrorCode } from "../../common/http/index.js";
import { decodeCursor, encodeCursor } from "../../common/pagination/index.js";
import { PrismaService } from "../../infrastructure/prisma/index.js";
import { mediaUrl } from "../media/index.js";

export const PAGE_KINDS = ["PAGE", "POLICY", "BLOG_POST"] as const;
export type PageKind = (typeof PAGE_KINDS)[number];
export const BANNER_PLACEMENTS = ["HOME_HERO", "HOME_SECONDARY"] as const;

const blogCursor = z.object({ p: z.iso.datetime(), i: z.uuid() });

/** Read-only public CMS (API plan §3.5): PUBLISHED content only, no staff data. */
@Injectable()
export class PublicCmsService {
  private readonly prisma: PrismaService;

  constructor(prisma: PrismaService) {
    this.prisma = prisma;
  }

  async page(kind: PageKind, slug: string) {
    const row = await this.prisma.client.cmsPage.findFirst({
      where: { kind, slug, status: "PUBLISHED" },
      include: { cover: true },
    });
    if (!row) throw new ApiException(ErrorCode.NOT_FOUND);
    const path =
      kind === "BLOG_POST"
        ? `/blog/${row.slug}`
        : kind === "POLICY"
          ? `/policies/${row.slug}`
          : `/${row.slug}`;
    return {
      kind: row.kind,
      slug: row.slug,
      title: row.title,
      summary: row.summary,
      body: row.body,
      publishedAt: row.publishedAt,
      updatedAt: row.updatedAt,
      cover: row.cover ? { url: mediaUrl(row.cover.id), altText: row.cover.altText } : null,
      seo: {
        title: row.seoTitle ?? row.title.slice(0, 70),
        description: row.seoDescription ?? (row.summary ?? "").slice(0, 160),
        canonicalPath: path,
        imageUrl: row.cover ? mediaUrl(row.cover.id) : null,
      },
    };
  }

  async blog(limit: number, cursor?: string) {
    const position = cursor ? decodeCursor(cursor, blogCursor) : null;
    const rows = await this.prisma.client.cmsPage.findMany({
      where: {
        kind: "BLOG_POST",
        status: "PUBLISHED",
        ...(position
          ? {
              OR: [
                { publishedAt: { lt: new Date(position.p) } },
                { publishedAt: new Date(position.p), id: { gt: position.i } },
              ],
            }
          : {}),
      },
      orderBy: [{ publishedAt: "desc" }, { id: "asc" }],
      take: limit + 1,
    });
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    return {
      items: page.map((row) => ({
        slug: row.slug,
        title: row.title,
        summary: row.summary,
        publishedAt: row.publishedAt,
        coverUrl: row.coverMediaId ? mediaUrl(row.coverMediaId) : null,
      })),
      nextCursor:
        rows.length > limit && last?.publishedAt
          ? encodeCursor({ p: last.publishedAt.toISOString(), i: last.id })
          : null,
    };
  }

  async faqs() {
    const rows = await this.prisma.client.cmsFaq.findMany({
      where: { status: "PUBLISHED" },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    });
    return rows.map((row) => ({ question: row.question, answer: row.answer, topic: row.topic }));
  }

  async banners(placement?: string) {
    const now = new Date();
    const rows = await this.prisma.client.cmsBanner.findMany({
      where: {
        status: "PUBLISHED",
        ...(placement ? { placement } : {}),
        AND: [
          { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
          { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
        ],
      },
      include: { media: true },
      orderBy: [{ placement: "asc" }, { sortOrder: "asc" }, { id: "asc" }],
    });
    return rows.map((row) => ({
      title: row.title,
      subtitle: row.subtitle,
      placement: row.placement,
      imageUrl: mediaUrl(row.media.id),
      altText: row.media.altText,
      linkUrl: row.linkUrl,
    }));
  }

  async testimonials() {
    const rows = await this.prisma.client.cmsTestimonial.findMany({
      where: { status: "PUBLISHED", consentConfirmed: true },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    });
    return rows.map((row) => ({
      authorName: row.authorName,
      authorTitle: row.authorTitle,
      quote: row.quote,
      imageUrl: row.mediaId ? mediaUrl(row.mediaId) : null,
    }));
  }
}

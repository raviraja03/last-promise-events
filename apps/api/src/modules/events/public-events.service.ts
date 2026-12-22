import { Injectable } from "@nestjs/common";
import { z } from "zod";

import { ApiException, ErrorCode } from "../../common/http/index.js";
import { decodeCursor, encodeCursor } from "../../common/pagination/index.js";
import { Prisma, PrismaService } from "../../infrastructure/prisma/index.js";
import { mediaUrl } from "../media/index.js";

export interface PublicEventQuery {
  q?: string;
  category?: string;
  city?: string;
  dateFrom?: Date;
  dateTo?: Date;
  priceMin?: number;
  priceMax?: number;
  includePast?: boolean;
  cursor?: string;
  limit: number;
}

const cursorShape = z.object({ s: z.iso.datetime(), i: z.uuid() });

/**
 * Read-only public catalogue (API plan §3.5): PUBLISHED events only, no staff data (no version, actor
 * IDs or drafts). "From" prices are base prices in paise before fees and GST (D11).
 */
@Injectable()
export class PublicEventsService {
  private readonly prisma: PrismaService;

  constructor(prisma: PrismaService) {
    this.prisma = prisma;
  }

  async list(query: PublicEventQuery) {
    const now = new Date();
    const priceFiltered = query.priceMin !== undefined || query.priceMax !== undefined;
    const priceFilter: Prisma.BigIntFilter = {
      ...(query.priceMin !== undefined ? { gte: BigInt(query.priceMin) } : {}),
      ...(query.priceMax !== undefined ? { lte: BigInt(query.priceMax) } : {}),
    };
    const and: Prisma.CatalogueEventWhereInput[] = [
      { status: "PUBLISHED" },
      query.includePast ? {} : { endsAt: { gte: now } },
      query.city ? { city: { slug: query.city } } : {},
      query.category
        ? { OR: [{ category: { slug: query.category } }, { category: { parent: { slug: query.category } } }] }
        : {},
      query.dateFrom ? { endsAt: { gte: query.dateFrom } } : {},
      query.dateTo ? { startsAt: { lte: query.dateTo } } : {},
      priceFiltered ? { ticketTypes: { some: { isActive: true, priceMinor: priceFilter } } } : {},
      query.q
        ? {
            OR: [
              { title: { contains: query.q, mode: "insensitive" } },
              { summary: { contains: query.q, mode: "insensitive" } },
              { tags: { some: { tag: { name: { contains: query.q, mode: "insensitive" } } } } },
              { venue: { name: { contains: query.q, mode: "insensitive" } } },
            ],
          }
        : {},
    ];
    if (query.cursor) {
      const position = decodeCursor(query.cursor, cursorShape);
      const startsAt = new Date(position.s);
      and.push({ OR: [{ startsAt: { gt: startsAt } }, { startsAt, id: { gt: position.i } }] });
    }
    const rows = await this.prisma.client.catalogueEvent.findMany({
      where: { AND: and },
      include: {
        category: true,
        city: true,
        venue: true,
        ticketTypes: { where: { isActive: true }, select: { priceMinor: true, currency: true } },
      },
      orderBy: [{ startsAt: "asc" }, { id: "asc" }],
      take: query.limit + 1,
    });
    const page = rows.slice(0, query.limit);
    const last = page.at(-1);
    const nextCursor =
      rows.length > query.limit && last ? encodeCursor({ s: last.startsAt.toISOString(), i: last.id }) : null;
    const items = page.map((row) => {
      const prices = row.ticketTypes.map((ticket) => ticket.priceMinor);
      const from = prices.length > 0 ? prices.reduce((min, price) => (price < min ? price : min)) : null;
      return {
        // The id is what POST /public/bookings takes as eventId (Phase 12 handover).
        id: row.id,
        slug: row.slug,
        title: row.title,
        summary: row.summary,
        startsAt: row.startsAt,
        endsAt: row.endsAt,
        timezone: row.timezone,
        category: { slug: row.category.slug, name: row.category.name },
        city: { slug: row.city.slug, name: row.city.name },
        venue: row.venue ? { name: row.venue.name, locality: row.venue.locality } : null,
        coverUrl: row.coverMediaId ? mediaUrl(row.coverMediaId) : null,
        fromPriceMinor: from === null ? null : Number(from),
        currency: "INR",
      };
    });
    return { items, nextCursor };
  }

  async detail(slug: string) {
    const row = await this.prisma.client.catalogueEvent.findFirst({
      where: { slug, status: "PUBLISHED" },
      include: {
        category: { include: { parent: true } },
        city: true,
        venue: true,
        cover: true,
        schedules: { orderBy: [{ startsAt: "asc" }, { sortOrder: "asc" }] },
        media: { include: { media: true }, orderBy: [{ sortOrder: "asc" }] },
        tags: { include: { tag: true } },
        ticketTypes: { where: { isActive: true }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] },
      },
    });
    if (!row) throw new ApiException(ErrorCode.NOT_FOUND);
    const now = Date.now();
    return {
      id: row.id,
      slug: row.slug,
      title: row.title,
      summary: row.summary,
      description: row.description,
      startsAt: row.startsAt,
      endsAt: row.endsAt,
      timezone: row.timezone,
      category: {
        slug: row.category.slug,
        name: row.category.name,
        parent: row.category.parent
          ? { slug: row.category.parent.slug, name: row.category.parent.name }
          : null,
      },
      city: { slug: row.city.slug, name: row.city.name },
      venue: row.venue
        ? {
            name: row.venue.name,
            addressLine1: row.venue.addressLine1,
            addressLine2: row.venue.addressLine2,
            locality: row.venue.locality,
            pin: row.venue.pin,
            latitude: row.venue.latitude === null ? null : Number(row.venue.latitude),
            longitude: row.venue.longitude === null ? null : Number(row.venue.longitude),
            facilities: row.venue.facilities,
            accessibilityNotes: row.venue.accessibilityNotes,
            mapUrl: row.venue.mapUrl,
          }
        : null,
      cover: row.cover
        ? {
            url: mediaUrl(row.cover.id),
            altText: row.cover.altText,
            width: row.cover.width,
            height: row.cover.height,
          }
        : null,
      schedule: row.schedules.map((item) => ({
        title: item.title,
        description: item.description,
        startsAt: item.startsAt,
        endsAt: item.endsAt,
      })),
      gallery: row.media.map((item) =>
        item.kind === "IMAGE" && item.media
          ? {
              kind: "IMAGE" as const,
              url: mediaUrl(item.media.id),
              altText: item.media.altText,
              caption: item.caption,
            }
          : { kind: "VIDEO" as const, videoUrl: item.videoUrl, caption: item.caption },
      ),
      tags: row.tags.map((link) => ({ slug: link.tag.slug, name: link.tag.name })),
      ticketTypes: row.ticketTypes.map((ticket) => ({
        id: ticket.id,
        name: ticket.name,
        kind: ticket.kind,
        description: ticket.description,
        priceMinor: Number(ticket.priceMinor),
        currency: ticket.currency,
        minPerOrder: ticket.minPerOrder,
        maxPerOrder: ticket.maxPerOrder,
        salesStartAt: ticket.salesStartAt,
        salesEndAt: ticket.salesEndAt,
        // Availability (sold, held, sold out) arrives with inventory in the booking phase.
        onSale:
          (!ticket.salesStartAt || ticket.salesStartAt.getTime() <= now) &&
          (!ticket.salesEndAt || ticket.salesEndAt.getTime() > now) &&
          row.endsAt.getTime() > now,
      })),
      seo: {
        title: row.seoTitle ?? row.title.slice(0, 70),
        description: row.seoDescription ?? row.summary.slice(0, 160),
        canonicalPath: `/events/${row.slug}`,
        imageUrl: row.cover ? mediaUrl(row.cover.id) : null,
      },
    };
  }
}

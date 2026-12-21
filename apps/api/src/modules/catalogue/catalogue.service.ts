import { Injectable } from "@nestjs/common";

import type { RequestContext } from "../../common/auth/index.js";
import {
  alreadyExists,
  ApiException,
  ErrorCode,
  invalidFields,
  isUniqueViolation,
} from "../../common/http/index.js";
import { type PageQuery, pageWindow } from "../../common/pagination/index.js";
import { slugify } from "../../common/text/index.js";
import { Prisma, PrismaService, type PrismaTx } from "../../infrastructure/prisma/index.js";
import { AuditService } from "../audit/index.js";

export interface CityInput {
  slug?: string;
  name: string;
  state: string;
  timezone?: string;
  isActive?: boolean;
}

export interface CategoryInput {
  parentId?: string | null;
  slug?: string;
  name: string;
  description?: string | null;
  sortOrder?: number;
  isActive?: boolean;
}

export interface TagInput {
  slug?: string;
  name: string;
}

export interface VenueInput {
  cityId: string;
  slug?: string;
  name: string;
  addressLine1: string;
  addressLine2?: string | null;
  locality?: string | null;
  pin: string;
  latitude?: number | null;
  longitude?: number | null;
  capacity?: number | null;
  facilities?: string[];
  accessibilityNotes?: string | null;
  mapUrl?: string | null;
  isActive?: boolean;
}

const PERMISSION = "catalogue.manage";

type VenueRow = Prisma.VenueGetPayload<{ include: { city: true } }>;

export function venueView(row: VenueRow) {
  return {
    id: row.id,
    cityId: row.cityId,
    city: { id: row.city.id, name: row.city.name, slug: row.city.slug },
    slug: row.slug,
    name: row.name,
    addressLine1: row.addressLine1,
    addressLine2: row.addressLine2,
    locality: row.locality,
    pin: row.pin,
    latitude: row.latitude === null ? null : Number(row.latitude),
    longitude: row.longitude === null ? null : Number(row.longitude),
    capacity: row.capacity,
    facilities: row.facilities,
    accessibilityNotes: row.accessibilityNotes,
    mapUrl: row.mapUrl,
    isActive: row.isActive,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/** Plain JSON for audit before/after (Decimal → number). */
function auditable(value: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !["createdAt", "updatedAt", "city"].includes(key))
      .map(([key, entry]) => [key, entry instanceof Prisma.Decimal ? Number(entry) : entry]),
  );
}

/**
 * Catalogue reference data (Phase 5, D23): cities, two-level categories, tags and venues. Nothing is
 * deleted (events refer to it): entries are deactivated instead, which hides them from new events and
 * from the public API while existing events keep their references.
 */
@Injectable()
export class CatalogueService {
  private readonly prisma: PrismaService;
  private readonly audit: AuditService;

  constructor(prisma: PrismaService, audit: AuditService) {
    this.prisma = prisma;
    this.audit = audit;
  }

  private slugOf(input: { slug?: string; name: string }, max: number): string {
    const slug = input.slug ?? slugify(input.name, max);
    if (slug.length < 2) throw invalidFields({ slug: "Enter a slug (the name has no usable letters)." });
    return slug;
  }

  /** Runs a write; a duplicate slug becomes a 409 on `slug` instead of a 500. */
  private async write<T>(run: (tx: PrismaTx) => Promise<T>): Promise<T> {
    try {
      return await this.prisma.client.$transaction(run);
    } catch (error) {
      if (isUniqueViolation(error)) throw alreadyExists("slug", "That slug is already used.");
      throw error;
    }
  }

  // ─── Cities ─────────────────────────────────────────────────────────────────────────────────────

  listCities(options: { activeOnly?: boolean } = {}) {
    return this.prisma.client.city.findMany({
      where: options.activeOnly ? { isActive: true } : {},
      orderBy: [{ name: "asc" }],
    });
  }

  createCity(context: RequestContext, input: CityInput) {
    return this.write(async (tx) => {
      const city = await tx.city.create({ data: { ...input, slug: this.slugOf(input, 80) } });
      await this.audit.record(
        context,
        {
          action: "city.created",
          targetType: "city",
          targetId: city.id,
          permissionKey: PERMISSION,
          after: auditable(city),
        },
        tx,
      );
      return city;
    });
  }

  updateCity(context: RequestContext, id: string, input: Partial<CityInput>) {
    return this.write(async (tx) => {
      const before = await tx.city.findUnique({ where: { id } });
      if (!before) throw new ApiException(ErrorCode.NOT_FOUND);
      const city = await tx.city.update({ where: { id }, data: input });
      await this.audit.record(
        context,
        {
          action: "city.updated",
          targetType: "city",
          targetId: id,
          permissionKey: PERMISSION,
          before: auditable(before),
          after: auditable(city),
        },
        tx,
      );
      return city;
    });
  }

  // ─── Categories (two levels) ────────────────────────────────────────────────────────────────────

  async listCategories(options: { activeOnly?: boolean } = {}) {
    const rows = await this.prisma.client.eventCategory.findMany({
      where: options.activeOnly ? { isActive: true } : {},
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    });
    // A tree: top-level categories with their subcategories (an inactive parent hides its children).
    const top = rows.filter((row) => row.parentId === null);
    return top.map((parent) => ({
      ...parent,
      children: rows.filter((row) => row.parentId === parent.id),
    }));
  }

  private async assertParent(tx: PrismaTx, parentId: string, selfId?: string): Promise<void> {
    if (parentId === selfId) throw invalidFields({ parentId: "A category cannot be its own parent." });
    const parent = await tx.eventCategory.findUnique({ where: { id: parentId } });
    if (!parent) throw invalidFields({ parentId: "Unknown parent category." });
    if (parent.parentId !== null) {
      throw invalidFields({ parentId: "Subcategories cannot have subcategories (two levels only)." });
    }
    if (selfId && (await tx.eventCategory.count({ where: { parentId: selfId } })) > 0) {
      throw invalidFields({ parentId: "This category has subcategories, so it must stay top-level." });
    }
  }

  createCategory(context: RequestContext, input: CategoryInput) {
    return this.write(async (tx) => {
      if (input.parentId) await this.assertParent(tx, input.parentId);
      const category = await tx.eventCategory.create({ data: { ...input, slug: this.slugOf(input, 80) } });
      await this.audit.record(
        context,
        {
          action: "category.created",
          targetType: "category",
          targetId: category.id,
          permissionKey: PERMISSION,
          after: auditable(category),
        },
        tx,
      );
      return category;
    });
  }

  updateCategory(context: RequestContext, id: string, input: Partial<CategoryInput>) {
    return this.write(async (tx) => {
      const before = await tx.eventCategory.findUnique({ where: { id } });
      if (!before) throw new ApiException(ErrorCode.NOT_FOUND);
      if (input.parentId) await this.assertParent(tx, input.parentId, id);
      const category = await tx.eventCategory.update({ where: { id }, data: input });
      await this.audit.record(
        context,
        {
          action: "category.updated",
          targetType: "category",
          targetId: id,
          permissionKey: PERMISSION,
          before: auditable(before),
          after: auditable(category),
        },
        tx,
      );
      return category;
    });
  }

  // ─── Tags ───────────────────────────────────────────────────────────────────────────────────────

  listTags() {
    return this.prisma.client.eventTag.findMany({ orderBy: [{ name: "asc" }] });
  }

  createTag(context: RequestContext, input: TagInput) {
    return this.write(async (tx) => {
      const tag = await tx.eventTag.create({ data: { name: input.name, slug: this.slugOf(input, 60) } });
      await this.audit.record(
        context,
        {
          action: "tag.created",
          targetType: "tag",
          targetId: tag.id,
          permissionKey: PERMISSION,
          after: auditable(tag),
        },
        tx,
      );
      return tag;
    });
  }

  updateTag(context: RequestContext, id: string, input: Partial<TagInput>) {
    return this.write(async (tx) => {
      const before = await tx.eventTag.findUnique({ where: { id } });
      if (!before) throw new ApiException(ErrorCode.NOT_FOUND);
      const tag = await tx.eventTag.update({ where: { id }, data: input });
      await this.audit.record(
        context,
        {
          action: "tag.updated",
          targetType: "tag",
          targetId: id,
          permissionKey: PERMISSION,
          before: auditable(before),
          after: auditable(tag),
        },
        tx,
      );
      return tag;
    });
  }

  // ─── Venues ─────────────────────────────────────────────────────────────────────────────────────

  async listVenues(query: PageQuery & { q?: string; cityId?: string; activeOnly?: boolean }) {
    const where: Prisma.VenueWhereInput = {
      ...(query.cityId ? { cityId: query.cityId } : {}),
      ...(query.activeOnly ? { isActive: true } : {}),
      ...(query.q
        ? {
            OR: [
              { name: { contains: query.q, mode: "insensitive" } },
              { locality: { contains: query.q, mode: "insensitive" } },
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.client.venue.findMany({
        where,
        include: { city: true },
        orderBy: [{ name: "asc" }, { id: "asc" }],
        ...pageWindow(query),
      }),
      this.prisma.client.venue.count({ where }),
    ]);
    return { items: rows.map(venueView), total };
  }

  async venue(id: string) {
    const row = await this.prisma.client.venue.findUnique({ where: { id }, include: { city: true } });
    if (!row) throw new ApiException(ErrorCode.NOT_FOUND);
    return venueView(row);
  }

  private async assertCity(tx: PrismaTx, cityId: string): Promise<void> {
    const city = await tx.city.findUnique({ where: { id: cityId } });
    if (!city) throw invalidFields({ cityId: "Unknown city." });
    if (!city.isActive) throw invalidFields({ cityId: "This city is inactive." });
  }

  private venueData(input: Partial<VenueInput>) {
    const { latitude, longitude, ...rest } = input;
    return {
      ...rest,
      ...(latitude !== undefined
        ? { latitude: latitude === null ? null : new Prisma.Decimal(latitude) }
        : {}),
      ...(longitude !== undefined
        ? { longitude: longitude === null ? null : new Prisma.Decimal(longitude) }
        : {}),
    };
  }

  createVenue(context: RequestContext, input: VenueInput) {
    return this.write(async (tx) => {
      await this.assertCity(tx, input.cityId);
      const venue = await tx.venue.create({
        data: {
          ...this.venueData(input),
          cityId: input.cityId,
          slug: this.slugOf(input, 120),
        } as Prisma.VenueUncheckedCreateInput,
        include: { city: true },
      });
      await this.audit.record(
        context,
        {
          action: "venue.created",
          targetType: "venue",
          targetId: venue.id,
          permissionKey: PERMISSION,
          after: auditable(venue),
        },
        tx,
      );
      return venueView(venue);
    });
  }

  updateVenue(
    context: RequestContext,
    id: string,
    input: Partial<Omit<VenueInput, "cityId">> & { cityId?: string },
  ) {
    return this.write(async (tx) => {
      const before = await tx.venue.findUnique({ where: { id } });
      if (!before) throw new ApiException(ErrorCode.NOT_FOUND);
      // Events are scoped by their city and must sit in their venue's city, so a venue never moves:
      // create a new venue instead. (Also keeps this module off the events module's tables, ADR-004.)
      if (input.cityId && input.cityId !== before.cityId) {
        throw invalidFields({ cityId: "A venue's city cannot change. Create a new venue instead." });
      }
      const latitude = input.latitude === undefined ? before.latitude : input.latitude;
      const longitude = input.longitude === undefined ? before.longitude : input.longitude;
      if ((latitude === null) !== (longitude === null)) {
        throw invalidFields({ latitude: "Give both latitude and longitude, or neither." });
      }
      const venue = await tx.venue.update({
        where: { id },
        data: this.venueData(input) as Prisma.VenueUncheckedUpdateInput,
        include: { city: true },
      });
      await this.audit.record(
        context,
        {
          action: "venue.updated",
          targetType: "venue",
          targetId: id,
          permissionKey: PERMISSION,
          before: auditable(before),
          after: auditable(venue),
        },
        tx,
      );
      return venueView(venue);
    });
  }

  // ─── For the events module ──────────────────────────────────────────────────────────────────────

  /**
   * Checks an event's references inside the caller's transaction: the category, city and venue exist
   * and are active, and the venue is in the city. Returns the city's timezone (the event default).
   * `allowInactive` lists references the event already had: keeping them is fine, choosing them is not.
   */
  async assertEventReferences(
    tx: PrismaTx,
    input: { categoryId: string; cityId: string; venueId: string | null },
    allowInactive: { categoryId?: string; cityId?: string; venueId?: string | null } = {},
  ): Promise<{ timezone: string; venueCapacity: number | null }> {
    const [category, city, venue] = await Promise.all([
      tx.eventCategory.findUnique({ where: { id: input.categoryId } }),
      tx.city.findUnique({ where: { id: input.cityId } }),
      input.venueId ? tx.venue.findUnique({ where: { id: input.venueId } }) : Promise.resolve(null),
    ]);
    const problems: Record<string, string> = {};
    if (!category) problems.categoryId = "Unknown category.";
    else if (!category.isActive && allowInactive.categoryId !== category.id) {
      problems.categoryId = "This category is inactive.";
    }
    if (!city) problems.cityId = "Unknown city.";
    else if (!city.isActive && allowInactive.cityId !== city.id) problems.cityId = "This city is inactive.";
    if (input.venueId) {
      if (!venue) problems.venueId = "Unknown venue.";
      else if (!venue.isActive && allowInactive.venueId !== venue.id)
        problems.venueId = "This venue is inactive.";
      else if (venue.cityId !== input.cityId) problems.venueId = "The venue is not in the event's city.";
    }
    if (Object.keys(problems).length > 0) throw invalidFields(problems);
    return { timezone: city!.timezone, venueCapacity: venue?.capacity ?? null };
  }

  /** Tag IDs must all exist. */
  async assertTags(tx: PrismaTx, tagIds: readonly string[]): Promise<void> {
    const unique = [...new Set(tagIds)];
    if (unique.length === 0) return;
    if ((await tx.eventTag.count({ where: { id: { in: unique } } })) !== unique.length) {
      throw invalidFields({ tagIds: "Unknown tag." });
    }
  }
}

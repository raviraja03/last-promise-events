import { Body, Controller, Get, Param, Patch, Post, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { z } from "zod";

import {
  Ctx,
  Public,
  type RequestContext,
  RequireAnyPermission,
  RequirePermission,
} from "../../common/auth/index.js";
import { ApiResult } from "../../common/http/index.js";
import { pageMeta, pageQuerySchema, searchSchema } from "../../common/pagination/index.js";
import { slugSchema } from "../../common/text/index.js";
import { CatalogueService } from "./catalogue.service.js";

const idParam = z.object({ id: z.uuid() });
const optionalText = (max: number) => z.string().trim().max(max).nullable().optional();
const booleanQuery = z.enum(["true", "false"]).transform((value) => value === "true");

/** IANA zone names only (Intl must know it), e.g. Asia/Kolkata. */
const timezone = z
  .string()
  .trim()
  .max(64)
  .refine((value) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: value });
      return /^[A-Za-z]+\/[A-Za-z_]+(?:\/[A-Za-z_]+)?$/.test(value);
    } catch {
      return false;
    }
  }, "Use an IANA time zone such as Asia/Kolkata");

const cityCreate = z.object({
  slug: slugSchema(80).optional(),
  name: z.string().trim().min(2).max(120),
  state: z.string().trim().min(2).max(120),
  timezone: timezone.optional(),
  isActive: z.boolean().optional(),
});
const cityUpdate = cityCreate.partial();

const categoryCreate = z.object({
  parentId: z.uuid().nullable().optional(),
  slug: slugSchema(80).optional(),
  name: z.string().trim().min(2).max(120),
  description: optionalText(500),
  sortOrder: z.number().int().min(0).max(10_000).optional(),
  isActive: z.boolean().optional(),
});
const categoryUpdate = categoryCreate.partial();

const tagCreate = z.object({ slug: slugSchema(60).optional(), name: z.string().trim().min(2).max(80) });
const tagUpdate = tagCreate.partial();

const venueBase = z.object({
  slug: slugSchema(120).optional(),
  name: z.string().trim().min(2).max(160),
  addressLine1: z.string().trim().min(3).max(200),
  addressLine2: optionalText(200),
  locality: optionalText(120),
  pin: z
    .string()
    .trim()
    .regex(/^[1-9][0-9]{5}$/, "Enter a 6-digit PIN code"),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
  capacity: z.number().int().min(1).max(1_000_000).nullable().optional(),
  facilities: z.array(z.string().trim().min(1).max(60)).max(30).optional(),
  accessibilityNotes: optionalText(1000),
  mapUrl: z
    .url({ protocol: /^https$/ })
    .max(500)
    .nullable()
    .optional(),
  isActive: z.boolean().optional(),
});
const bothOrNeither = (value: { latitude?: number | null; longitude?: number | null }) =>
  (value.latitude === undefined || value.latitude === null) ===
  (value.longitude === undefined || value.longitude === null);
const venueCreate = venueBase
  .extend({ cityId: z.uuid() })
  .refine(bothOrNeither, { message: "Give both latitude and longitude, or neither", path: ["latitude"] });
const venueUpdate = venueBase.partial().extend({ cityId: z.uuid().optional() });
const venueList = pageQuerySchema.extend({
  q: searchSchema,
  cityId: z.uuid().optional(),
  active: booleanQuery.optional(),
});

/** Readers of reference data: event editors pick from it, catalogue managers maintain it. */
const READERS = ["events.read", "catalogue.manage"] as const;

@ApiTags("catalogue")
@ApiBearerAuth("session")
@Controller({ path: "admin", version: "1" })
export class CatalogueAdminController {
  private readonly catalogue: CatalogueService;

  constructor(catalogue: CatalogueService) {
    this.catalogue = catalogue;
  }

  @Get("cities")
  @RequireAnyPermission(...READERS)
  @ApiOperation({ summary: "All cities, including inactive ones" })
  cities() {
    return this.catalogue.listCities();
  }

  @Post("cities")
  @RequirePermission("catalogue.manage")
  @ApiOperation({ summary: "Create a city" })
  createCity(
    @Ctx() context: RequestContext,
    @Body({ schema: cityCreate }) body: z.output<typeof cityCreate>,
  ) {
    return this.catalogue.createCity(context, body);
  }

  @Patch("cities/:id")
  @RequirePermission("catalogue.manage")
  @ApiOperation({ summary: "Edit or deactivate a city" })
  updateCity(
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: cityUpdate }) body: z.output<typeof cityUpdate>,
  ) {
    return this.catalogue.updateCity(context, params.id, body);
  }

  @Get("categories")
  @RequireAnyPermission(...READERS)
  @ApiOperation({ summary: "Categories with their subcategories, including inactive ones" })
  categories() {
    return this.catalogue.listCategories();
  }

  @Post("categories")
  @RequirePermission("catalogue.manage")
  @ApiOperation({ summary: "Create a category, or a subcategory (with parentId)" })
  createCategory(
    @Ctx() context: RequestContext,
    @Body({ schema: categoryCreate }) body: z.output<typeof categoryCreate>,
  ) {
    return this.catalogue.createCategory(context, body);
  }

  @Patch("categories/:id")
  @RequirePermission("catalogue.manage")
  @ApiOperation({ summary: "Edit, move or deactivate a category" })
  updateCategory(
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: categoryUpdate }) body: z.output<typeof categoryUpdate>,
  ) {
    return this.catalogue.updateCategory(context, params.id, body);
  }

  @Get("tags")
  @RequireAnyPermission(...READERS)
  @ApiOperation({ summary: "All tags" })
  tags() {
    return this.catalogue.listTags();
  }

  @Post("tags")
  @RequirePermission("catalogue.manage")
  @ApiOperation({ summary: "Create a tag" })
  createTag(@Ctx() context: RequestContext, @Body({ schema: tagCreate }) body: z.output<typeof tagCreate>) {
    return this.catalogue.createTag(context, body);
  }

  @Patch("tags/:id")
  @RequirePermission("catalogue.manage")
  @ApiOperation({ summary: "Rename a tag" })
  updateTag(
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: tagUpdate }) body: z.output<typeof tagUpdate>,
  ) {
    return this.catalogue.updateTag(context, params.id, body);
  }

  @Get("venues")
  @RequireAnyPermission(...READERS)
  @ApiOperation({ summary: "Venues (filter by city, text, active)" })
  async venues(@Query({ schema: venueList }) query: z.output<typeof venueList>) {
    const { items, total } = await this.catalogue.listVenues({ ...query, activeOnly: query.active });
    return new ApiResult(items, pageMeta(query, total));
  }

  @Get("venues/:id")
  @RequireAnyPermission(...READERS)
  @ApiOperation({ summary: "One venue" })
  venue(@Param({ schema: idParam }) params: z.output<typeof idParam>) {
    return this.catalogue.venue(params.id);
  }

  @Post("venues")
  @RequirePermission("catalogue.manage")
  @ApiOperation({ summary: "Create a venue" })
  createVenue(
    @Ctx() context: RequestContext,
    @Body({ schema: venueCreate }) body: z.output<typeof venueCreate>,
  ) {
    return this.catalogue.createVenue(context, body);
  }

  @Patch("venues/:id")
  @RequirePermission("catalogue.manage")
  @ApiOperation({ summary: "Edit or deactivate a venue (its city cannot change)" })
  updateVenue(
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: venueUpdate }) body: z.output<typeof venueUpdate>,
  ) {
    return this.catalogue.updateVenue(context, params.id, body);
  }
}

const PUBLIC_LIMIT = { default: { limit: 120, ttl: 60_000 } };

@ApiTags("public")
@Controller({ path: "public", version: "1" })
export class CataloguePublicController {
  private readonly catalogue: CatalogueService;

  constructor(catalogue: CatalogueService) {
    this.catalogue = catalogue;
  }

  @Get("cities")
  @Public()
  @Throttle(PUBLIC_LIMIT)
  @ApiOperation({ summary: "Active cities" })
  async cities() {
    const rows = await this.catalogue.listCities({ activeOnly: true });
    return rows.map((row) => ({ id: row.id, slug: row.slug, name: row.name, state: row.state }));
  }

  @Get("categories")
  @Public()
  @Throttle(PUBLIC_LIMIT)
  @ApiOperation({ summary: "Active categories with their active subcategories" })
  async categories() {
    const tree = await this.catalogue.listCategories({ activeOnly: true });
    const view = (row: { id: string; slug: string; name: string; description: string | null }) => ({
      id: row.id,
      slug: row.slug,
      name: row.name,
      description: row.description,
    });
    return tree.map((parent) => ({ ...view(parent), children: parent.children.map(view) }));
  }

  @Get("tags")
  @Public()
  @Throttle(PUBLIC_LIMIT)
  @ApiOperation({ summary: "Tags" })
  async tags() {
    const rows = await this.catalogue.listTags();
    return rows.map((row) => ({ id: row.id, slug: row.slug, name: row.name }));
  }
}

export { PUBLIC_LIMIT };

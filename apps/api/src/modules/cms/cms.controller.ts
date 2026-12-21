import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  type Type,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { z } from "zod";

import {
  Ctx,
  CurrentPrincipal,
  type Principal,
  Public,
  type RequestContext,
  RequirePermission,
} from "../../common/auth/index.js";
import { ApiResult } from "../../common/http/index.js";
import {
  cursorMeta,
  cursorQuerySchema,
  enumListFilter,
  pageMeta,
  pageQuerySchema,
  searchSchema,
} from "../../common/pagination/index.js";
import { slugSchema } from "../../common/text/index.js";
import { PUBLIC_LIMIT } from "../catalogue/index.js";
import { type CmsAction, type CmsCollection, CMS_STATUSES, CmsService } from "./cms.service.js";
import { BANNER_PLACEMENTS, PAGE_KINDS, PublicCmsService } from "./public-cms.service.js";

const idParam = z.object({ id: z.uuid() });
const version = z.number().int().min(1);
const optionalText = (max: number) => z.string().trim().max(max).nullable().optional();
const sortOrder = z.number().int().min(0).max(10_000).optional();
const instant = z.iso.datetime({ offset: true });
const transitionSchema = z.object({ version, reason: z.string().trim().min(5).max(500).optional() });

/** A same-site path ("/events/x") or an https URL. Never javascript:, data: or protocol-relative. */
const linkUrl = z
  .string()
  .trim()
  .max(500)
  .refine(
    (value) => (value.startsWith("/") && !value.startsWith("//")) || /^https:\/\/[^\s]+$/.test(value),
    "Use a path starting with / or an https:// link",
  );

const pageFields = {
  slug: slugSchema(120).optional(),
  title: z.string().trim().min(3).max(160),
  summary: optionalText(300),
  body: z.string().max(100_000).optional(),
  seoTitle: optionalText(70),
  seoDescription: optionalText(160),
  coverMediaId: z.uuid().nullable().optional(),
};
const pageCreate = z.object({ kind: z.enum(PAGE_KINDS), ...pageFields });
const pageUpdate = z.object(pageFields).partial().extend({ version });

const bannerFields = {
  title: z.string().trim().min(2).max(120),
  subtitle: optionalText(200),
  mediaId: z.uuid(),
  linkUrl: linkUrl.nullable().optional(),
  placement: z.enum(BANNER_PLACEMENTS),
  sortOrder,
  startsAt: instant.nullable().optional(),
  endsAt: instant.nullable().optional(),
};
const windowOrder = (value: { startsAt?: string | null; endsAt?: string | null }) =>
  !value.startsAt || !value.endsAt || Date.parse(value.endsAt) > Date.parse(value.startsAt);
const bannerCreate = z
  .object(bannerFields)
  .refine(windowOrder, { message: "The banner must end after it starts", path: ["endsAt"] });
const bannerUpdate = z
  .object(bannerFields)
  .partial()
  .extend({ version })
  .refine(windowOrder, { message: "The banner must end after it starts", path: ["endsAt"] });

const faqFields = {
  question: z.string().trim().min(5).max(300),
  answer: z.string().trim().min(5).max(3000),
  topic: optionalText(60),
  sortOrder,
};
const faqCreate = z.object(faqFields);
const faqUpdate = z.object(faqFields).partial().extend({ version });

const testimonialFields = {
  authorName: z.string().trim().min(2).max(120),
  authorTitle: optionalText(120),
  quote: z.string().trim().min(10).max(1000),
  mediaId: z.uuid().nullable().optional(),
  consentConfirmed: z.boolean().optional(),
  sortOrder,
};
const testimonialCreate = z.object(testimonialFields);
const testimonialUpdate = z.object(testimonialFields).partial().extend({ version });

const baseList = pageQuerySchema.extend({ q: searchSchema, status: enumListFilter(CMS_STATUSES) });
const pageList = baseList.extend({ kind: z.enum(PAGE_KINDS).optional() });

/** Banner windows arrive as ISO strings (JSON); the database wants Dates. */
function withDates(body: Record<string, unknown>): Record<string, unknown> {
  const out = { ...body };
  for (const key of ["startsAt", "endsAt"]) {
    if (typeof out[key] === "string") out[key] = new Date(out[key] as string);
  }
  return out;
}

/**
 * One admin controller per CMS collection, built from the same template so every collection has the
 * same routes and permissions: read (cms.read), write and archive (cms.manage), publish and unpublish
 * (cms.publish). Each route still declares its own schema and permission (deny-by-default contract).
 */
function cmsAdminController(
  collection: CmsCollection,
  label: string,
  schemas: { create: z.ZodType; update: z.ZodType; list: z.ZodType },
): Type {
  const { create: createSchema, update: updateSchema, list: listSchema } = schemas;

  @ApiTags("cms")
  @ApiBearerAuth("session")
  @Controller({ path: `admin/cms/${collection}`, version: "1" })
  class CmsCollectionController {
    private readonly cms: CmsService;

    constructor(@Inject(CmsService) cms: CmsService) {
      this.cms = cms;
    }

    @Get()
    @RequirePermission("cms.read")
    @ApiOperation({ summary: `List ${label} (any status)` })
    async list(@Query({ schema: listSchema }) query: z.output<typeof baseList> & { kind?: string }) {
      const { items, total } = await this.cms.list(collection, query);
      return new ApiResult(items, pageMeta(query, total));
    }

    @Get(":id")
    @RequirePermission("cms.read")
    @ApiOperation({ summary: `One of the ${label}, with its publish checklist` })
    detail(@Param({ schema: idParam }) params: z.output<typeof idParam>) {
      return this.cms.detail(collection, params.id);
    }

    @Get(":id/history")
    @RequirePermission("cms.read")
    @ApiOperation({ summary: `Audit history of one of the ${label}` })
    history(@Param({ schema: idParam }) params: z.output<typeof idParam>) {
      return this.cms.history(collection, params.id);
    }

    @Post()
    @RequirePermission("cms.manage")
    @ApiOperation({ summary: `Create one of the ${label} (as a draft)` })
    create(
      @CurrentPrincipal() principal: Principal,
      @Ctx() context: RequestContext,
      @Body({ schema: createSchema }) body: Record<string, unknown>,
    ) {
      return this.cms.create(principal, context, collection, withDates(body));
    }

    @Patch(":id")
    @RequirePermission("cms.manage")
    @ApiOperation({ summary: `Edit one of the ${label} (live content also needs cms.publish)` })
    update(
      @CurrentPrincipal() principal: Principal,
      @Ctx() context: RequestContext,
      @Param({ schema: idParam }) params: z.output<typeof idParam>,
      @Body({ schema: updateSchema }) body: Record<string, unknown> & { version: number },
    ) {
      return this.cms.update(principal, context, collection, params.id, {
        ...withDates(body),
        version: body.version,
      });
    }

    private move(
      action: CmsAction,
      principal: Principal,
      context: RequestContext,
      id: string,
      body: z.output<typeof transitionSchema>,
    ) {
      return this.cms.transition(principal, context, collection, id, action, body);
    }

    @Post(":id/publish")
    @HttpCode(200)
    @RequirePermission("cms.publish")
    @ApiOperation({ summary: "DRAFT or UNPUBLISHED → PUBLISHED" })
    publish(
      @CurrentPrincipal() principal: Principal,
      @Ctx() context: RequestContext,
      @Param({ schema: idParam }) params: z.output<typeof idParam>,
      @Body({ schema: transitionSchema }) body: z.output<typeof transitionSchema>,
    ) {
      return this.move("publish", principal, context, params.id, body);
    }

    @Post(":id/unpublish")
    @HttpCode(200)
    @RequirePermission("cms.publish")
    @ApiOperation({ summary: "PUBLISHED → UNPUBLISHED (reason required)" })
    unpublish(
      @CurrentPrincipal() principal: Principal,
      @Ctx() context: RequestContext,
      @Param({ schema: idParam }) params: z.output<typeof idParam>,
      @Body({ schema: transitionSchema }) body: z.output<typeof transitionSchema>,
    ) {
      return this.move("unpublish", principal, context, params.id, body);
    }

    @Post(":id/archive")
    @HttpCode(200)
    @RequirePermission("cms.manage")
    @ApiOperation({ summary: "DRAFT or UNPUBLISHED → ARCHIVED, permanently (reason required)" })
    archive(
      @CurrentPrincipal() principal: Principal,
      @Ctx() context: RequestContext,
      @Param({ schema: idParam }) params: z.output<typeof idParam>,
      @Body({ schema: transitionSchema }) body: z.output<typeof transitionSchema>,
    ) {
      return this.move("archive", principal, context, params.id, body);
    }
  }

  const name = `Cms${collection[0]!.toUpperCase()}${collection.slice(1)}Controller`;
  Object.defineProperty(CmsCollectionController, "name", { value: name });
  return CmsCollectionController;
}

export const CmsPagesController = cmsAdminController("pages", "pages, policies and blog posts", {
  create: pageCreate,
  update: pageUpdate,
  list: pageList,
});
export const CmsBannersController = cmsAdminController("banners", "banners", {
  create: bannerCreate,
  update: bannerUpdate,
  list: baseList,
});
export const CmsFaqsController = cmsAdminController("faqs", "FAQs", {
  create: faqCreate,
  update: faqUpdate,
  list: baseList,
});
export const CmsTestimonialsController = cmsAdminController("testimonials", "testimonials", {
  create: testimonialCreate,
  update: testimonialUpdate,
  list: baseList,
});

const slugParam = z.object({ slug: slugSchema(120) });
const bannerQuery = z.object({ placement: z.enum(BANNER_PLACEMENTS).optional() });

@ApiTags("public")
@Controller({ path: "public", version: "1" })
export class PublicCmsController {
  private readonly cms: PublicCmsService;

  constructor(cms: PublicCmsService) {
    this.cms = cms;
  }

  @Get("pages/:slug")
  @Public()
  @Throttle(PUBLIC_LIMIT)
  @ApiOperation({ summary: "A published page" })
  page(@Param({ schema: slugParam }) params: z.output<typeof slugParam>) {
    return this.cms.page("PAGE", params.slug);
  }

  @Get("policies/:slug")
  @Public()
  @Throttle(PUBLIC_LIMIT)
  @ApiOperation({ summary: "A published policy (privacy, terms, refunds, …)" })
  policy(@Param({ schema: slugParam }) params: z.output<typeof slugParam>) {
    return this.cms.page("POLICY", params.slug);
  }

  @Get("blog")
  @Public()
  @Throttle(PUBLIC_LIMIT)
  @ApiOperation({ summary: "Published blog posts, newest first (cursor)" })
  async blog(@Query({ schema: cursorQuerySchema }) query: z.output<typeof cursorQuerySchema>) {
    const { items, nextCursor } = await this.cms.blog(query.limit, query.cursor);
    return new ApiResult(items, cursorMeta(query.limit, nextCursor));
  }

  @Get("blog/:slug")
  @Public()
  @Throttle(PUBLIC_LIMIT)
  @ApiOperation({ summary: "A published blog post" })
  post(@Param({ schema: slugParam }) params: z.output<typeof slugParam>) {
    return this.cms.page("BLOG_POST", params.slug);
  }

  @Get("faqs")
  @Public()
  @Throttle(PUBLIC_LIMIT)
  @ApiOperation({ summary: "Published FAQs in order" })
  faqs() {
    return this.cms.faqs();
  }

  @Get("banners")
  @Public()
  @Throttle(PUBLIC_LIMIT)
  @ApiOperation({ summary: "Published banners showing now (optionally one placement)" })
  banners(@Query({ schema: bannerQuery }) query: z.output<typeof bannerQuery>) {
    return this.cms.banners(query.placement);
  }

  @Get("testimonials")
  @Public()
  @Throttle(PUBLIC_LIMIT)
  @ApiOperation({ summary: "Published testimonials (consent on record)" })
  testimonials() {
    return this.cms.testimonials();
  }
}

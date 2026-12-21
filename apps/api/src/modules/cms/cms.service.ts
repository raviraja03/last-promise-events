import { Injectable } from "@nestjs/common";

import type { Principal, RequestContext } from "../../common/auth/index.js";
import {
  alreadyExists,
  ApiException,
  ErrorCode,
  invalidFields,
  invalidTransition,
  isUniqueViolation,
  staleVersion,
} from "../../common/http/index.js";
import { type PageQuery, pageWindow } from "../../common/pagination/index.js";
import { slugify } from "../../common/text/index.js";
import { PrismaService, type PrismaTx } from "../../infrastructure/prisma/index.js";
import { AuditService } from "../audit/index.js";
import { mediaView, MediaService } from "../media/index.js";

export const CMS_STATUSES = ["DRAFT", "PUBLISHED", "UNPUBLISHED", "ARCHIVED"] as const;
export type CmsStatus = (typeof CMS_STATUSES)[number];
export const CMS_COLLECTIONS = ["pages", "banners", "faqs", "testimonials"] as const;
export type CmsCollection = (typeof CMS_COLLECTIONS)[number];
export type CmsAction = "publish" | "unpublish" | "archive";

/** DRAFT → PUBLISHED ⇄ UNPUBLISHED; DRAFT or UNPUBLISHED → ARCHIVED (terminal). No review step for CMS. */
export const CMS_TRANSITIONS: Readonly<
  Record<
    CmsAction,
    { from: readonly CmsStatus[]; to: CmsStatus; permission: string; reasonRequired: boolean }
  >
> = {
  publish: {
    from: ["DRAFT", "UNPUBLISHED"],
    to: "PUBLISHED",
    permission: "cms.publish",
    reasonRequired: false,
  },
  unpublish: { from: ["PUBLISHED"], to: "UNPUBLISHED", permission: "cms.publish", reasonRequired: true },
  archive: { from: ["DRAFT", "UNPUBLISHED"], to: "ARCHIVED", permission: "cms.manage", reasonRequired: true },
};

const EDITABLE: readonly CmsStatus[] = ["DRAFT", "PUBLISHED", "UNPUBLISHED"];

/** Columns every CMS row has. */
interface CmsRow {
  id: string;
  status: string;
  version: number;
  [key: string]: unknown;
}

/** The slice of a Prisma model delegate the generic lifecycle needs (cmsPage, cmsBanner, …). */
interface Delegate {
  findUnique(args: { where: { id: string }; include?: object }): Promise<CmsRow | null>;
  findMany(args: object): Promise<CmsRow[]>;
  count(args: object): Promise<number>;
  create(args: { data: object }): Promise<CmsRow>;
  updateMany(args: { where: { id: string; version: number }; data: object }): Promise<{ count: number }>;
}

interface CollectionSpec {
  readonly targetType: string;
  delegate(db: PrismaTx | PrismaService["client"]): Delegate;
  readonly include?: object;
  readonly mediaFields: readonly string[];
  readonly searchFields: readonly string[];
  readonly orderBy: object[];
  /** What blocks publishing (and what a live item must keep). */
  readiness(row: CmsRow): Readonly<Partial<Record<string, string>>>;
}

const media = { include: { cover: true } } as const;

export const COLLECTIONS: Readonly<Record<CmsCollection, CollectionSpec>> = {
  pages: {
    targetType: "cms_page",
    delegate: (db) => db.cmsPage as unknown as Delegate,
    include: media.include,
    mediaFields: ["coverMediaId"],
    searchFields: ["title", "slug"],
    orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
    readiness: (row) =>
      String(row.body ?? "").trim().length === 0 ? { body: "Write the page content before publishing." } : {},
  },
  banners: {
    targetType: "cms_banner",
    delegate: (db) => db.cmsBanner as unknown as Delegate,
    include: { media: true },
    mediaFields: ["mediaId"],
    searchFields: ["title"],
    orderBy: [{ placement: "asc" }, { sortOrder: "asc" }, { id: "asc" }],
    readiness: () => ({}),
  },
  faqs: {
    targetType: "cms_faq",
    delegate: (db) => db.cmsFaq as unknown as Delegate,
    mediaFields: [],
    searchFields: ["question", "topic"],
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    readiness: () => ({}),
  },
  testimonials: {
    targetType: "cms_testimonial",
    delegate: (db) => db.cmsTestimonial as unknown as Delegate,
    include: { media: true },
    mediaFields: ["mediaId"],
    searchFields: ["authorName"],
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    // Real testimonials only (execution plan Phase 4): the author's consent must be on record.
    readiness: (row) =>
      row.consentConfirmed === true
        ? {}
        : { consentConfirmed: "Confirm the author agreed to publication before publishing." },
  },
};

/** Readiness problems with the empty entries removed. */
function problemsOf(spec: CollectionSpec, row: CmsRow): Record<string, string> {
  return Object.fromEntries(
    Object.entries(spec.readiness(row)).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string",
    ),
  );
}

/** API view: media relations become media views; staff columns stay (admin only). */
export function cmsView(row: CmsRow) {
  const out: Record<string, unknown> = { ...row };
  for (const key of ["cover", "media"]) {
    const value = row[key] as Parameters<typeof mediaView>[0] | null | undefined;
    if (value !== undefined) out[key] = value ? mediaView(value) : null;
  }
  return out;
}

function snapshot(row: CmsRow): Record<string, unknown> {
  const { createdAt: _c, updatedAt: _u, cover: _cover, media: _media, body, ...rest } = row;
  return { ...rest, ...(typeof body === "string" ? { bodyLength: body.length } : {}) };
}

/**
 * CMS content (ADM-12, Phase 5): pages, policies and blog posts (one page model), banners, FAQs and
 * testimonials. One lifecycle for all of them, version-checked and audited. Editing live content also
 * needs cms.publish, so unpublished changes cannot reach the public without a publisher.
 */
@Injectable()
export class CmsService {
  private readonly prisma: PrismaService;
  private readonly audit: AuditService;
  private readonly media: MediaService;

  constructor(prisma: PrismaService, audit: AuditService, media: MediaService) {
    this.prisma = prisma;
    this.audit = audit;
    this.media = media;
  }

  async list(
    collection: CmsCollection,
    query: PageQuery & { q?: string; status?: CmsStatus[]; kind?: string },
  ) {
    const spec = COLLECTIONS[collection];
    const where = {
      ...(query.status ? { status: { in: query.status } } : {}),
      ...(query.kind ? { kind: query.kind } : {}),
      ...(query.q
        ? { OR: spec.searchFields.map((field) => ({ [field]: { contains: query.q, mode: "insensitive" } })) }
        : {}),
    };
    const delegate = spec.delegate(this.prisma.client);
    const [rows, total] = await Promise.all([
      delegate.findMany({
        where,
        orderBy: spec.orderBy,
        ...(spec.include ? { include: spec.include } : {}),
        ...pageWindow(query),
      }),
      delegate.count({ where }),
    ]);
    return { items: rows.map(cmsView), total };
  }

  private async load(
    db: PrismaTx | PrismaService["client"],
    collection: CmsCollection,
    id: string,
  ): Promise<CmsRow> {
    const spec = COLLECTIONS[collection];
    const row = await spec
      .delegate(db)
      .findUnique({ where: { id }, ...(spec.include ? { include: spec.include } : {}) });
    if (!row) throw new ApiException(ErrorCode.NOT_FOUND);
    return row;
  }

  async detail(collection: CmsCollection, id: string) {
    const row = await this.load(this.prisma.client, collection, id);
    return { ...cmsView(row), readiness: problemsOf(COLLECTIONS[collection], row) };
  }

  async history(collection: CmsCollection, id: string) {
    await this.load(this.prisma.client, collection, id);
    return this.audit.listForTarget(COLLECTIONS[collection].targetType, id);
  }

  private async write<T>(run: (tx: PrismaTx) => Promise<T>): Promise<T> {
    try {
      return await this.prisma.client.$transaction(run);
    } catch (error) {
      if (isUniqueViolation(error))
        throw alreadyExists("slug", "That slug is already used by another page of this kind.");
      throw error;
    }
  }

  private async checkMedia(
    tx: PrismaTx,
    collection: CmsCollection,
    data: Record<string, unknown>,
  ): Promise<void> {
    for (const field of COLLECTIONS[collection].mediaFields) {
      const value = data[field];
      if (typeof value === "string") await this.media.assertExists(tx, [value], field);
    }
  }

  async create(
    principal: Principal,
    context: RequestContext,
    collection: CmsCollection,
    data: Record<string, unknown>,
  ) {
    const spec = COLLECTIONS[collection];
    const id = await this.write(async (tx) => {
      await this.checkMedia(tx, collection, data);
      const values = { ...data };
      if (collection === "pages" && values.slug === undefined) {
        values.slug = slugify(String(values.title ?? ""), 120);
        if (String(values.slug).length < 2)
          throw invalidFields({ slug: "Enter a slug (the title has no usable letters)." });
      }
      const row = await spec.delegate(tx).create({
        data: { ...values, createdById: principal.id, updatedById: principal.id },
      });
      await this.audit.record(
        context,
        {
          action: `${spec.targetType}.created`,
          targetType: spec.targetType,
          targetId: row.id,
          permissionKey: "cms.manage",
          after: snapshot(row),
        },
        tx,
      );
      return row.id;
    });
    return this.detail(collection, id);
  }

  private assertLiveEdit(principal: Principal, row: CmsRow): void {
    if (row.status === "PUBLISHED" && !principal.permissions.has("cms.publish")) {
      throw new ApiException(ErrorCode.FORBIDDEN, {
        message:
          "This content is live. Changing it needs the right to publish; unpublish it or ask a publisher.",
        details: [{ path: "status", message: "live content", code: "LIVE_EDIT_REQUIRES_PUBLISH" }],
      });
    }
  }

  async update(
    principal: Principal,
    context: RequestContext,
    collection: CmsCollection,
    id: string,
    input: Record<string, unknown> & { version: number },
  ) {
    const spec = COLLECTIONS[collection];
    await this.write(async (tx) => {
      const before = await this.load(tx, collection, id);
      if (!EDITABLE.includes(before.status as CmsStatus)) throw invalidTransition(before.status, "editing");
      this.assertLiveEdit(principal, before);
      const { version, ...data } = input;
      await this.checkMedia(tx, collection, data);
      const { count } = await spec.delegate(tx).updateMany({
        where: { id, version },
        data: { ...data, version: { increment: 1 }, updatedById: principal.id },
      });
      if (count === 0) throw staleVersion();
      const after = await this.load(tx, collection, id);
      if (after.status === "PUBLISHED") {
        const problems = problemsOf(spec, after);
        if (Object.keys(problems).length > 0) {
          throw invalidFields(
            problems,
            "Live content must stay complete. Unpublish it first to make this change.",
          );
        }
      }
      await this.audit.record(
        context,
        {
          action: `${spec.targetType}.updated`,
          targetType: spec.targetType,
          targetId: id,
          permissionKey: "cms.manage",
          before: snapshot(before),
          after: snapshot(after),
        },
        tx,
      );
    });
    return this.detail(collection, id);
  }

  async transition(
    principal: Principal,
    context: RequestContext,
    collection: CmsCollection,
    id: string,
    action: CmsAction,
    input: { version: number; reason?: string },
  ) {
    const spec = COLLECTIONS[collection];
    const rule = CMS_TRANSITIONS[action];
    await this.prisma.client.$transaction(async (tx) => {
      const before = await this.load(tx, collection, id);
      if (!rule.from.includes(before.status as CmsStatus)) throw invalidTransition(before.status, action);
      if (rule.reasonRequired && !input.reason) throw invalidFields({ reason: "Give a reason." });
      if (action === "publish") {
        const problems = problemsOf(spec, before);
        if (Object.keys(problems).length > 0) {
          throw new ApiException(ErrorCode.VALIDATION_FAILED, {
            message: "This content is not ready yet.",
            fields: problems,
            details: Object.entries(problems).map(([path, message]) => ({
              path,
              message,
              code: "NOT_READY",
            })),
          });
        }
      }
      const { count } = await spec.delegate(tx).updateMany({
        where: { id, version: input.version },
        data: {
          status: rule.to,
          ...(rule.to === "PUBLISHED" ? { publishedAt: new Date() } : {}),
          version: { increment: 1 },
          updatedById: principal.id,
        },
      });
      if (count === 0) throw staleVersion();
      await this.audit.record(
        context,
        {
          action: `${spec.targetType}.${action}`,
          targetType: spec.targetType,
          targetId: id,
          permissionKey: rule.permission,
          before: { status: before.status },
          after: { status: rule.to },
          reason: input.reason ?? null,
        },
        tx,
      );
    });
    return this.detail(collection, id);
  }
}

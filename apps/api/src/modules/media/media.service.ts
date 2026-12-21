import { createHash, randomUUID } from "node:crypto";

import { Inject, Injectable } from "@nestjs/common";

import type { Principal, RequestContext } from "../../common/auth/index.js";
import { ApiException, ErrorCode, invalidFields } from "../../common/http/index.js";
import { type PageQuery, pageWindow } from "../../common/pagination/index.js";
import { APP_CONFIG, type AppConfig } from "../../config/index.js";
import { PrismaService, type PrismaTx } from "../../infrastructure/prisma/index.js";
import { OBJECT_STORAGE, type ObjectStorage } from "../../infrastructure/storage/index.js";
import { AuditService } from "../audit/index.js";
import { sniffImage } from "./image-sniff.js";

export interface MediaView {
  readonly id: string;
  readonly url: string;
  readonly mimeType: string;
  readonly byteSize: number;
  readonly width: number;
  readonly height: number;
  readonly originalName: string;
  readonly altText: string | null;
  readonly createdAt: Date;
}

/** Where clients fetch an image. Relative to the API origin today; a CDN URL once S3 exists (D15). */
export function mediaUrl(id: string): string {
  return `/api/v1/public/media/${id}`;
}

interface MediaRow {
  id: string;
  mimeType: string;
  byteSize: number;
  width: number;
  height: number;
  originalName: string;
  altText: string | null;
  createdAt: Date;
}

export function mediaView(row: MediaRow): MediaView {
  return {
    id: row.id,
    url: mediaUrl(row.id),
    mimeType: row.mimeType,
    byteSize: row.byteSize,
    width: row.width,
    height: row.height,
    originalName: row.originalName,
    altText: row.altText,
    createdAt: row.createdAt,
  };
}

/** A display name for the library: the client's file name, reduced to safe characters. */
function cleanName(name: string | undefined, extension: string): string {
  const base = (name ?? "")
    .split(/[\\/]/)
    .pop()!
    .replace(/[^\w .()-]+/g, "")
    .trim()
    .slice(0, 180);
  return base || `image.${extension}`;
}

@Injectable()
export class MediaService {
  private readonly prisma: PrismaService;
  private readonly storage: ObjectStorage;
  private readonly audit: AuditService;
  private readonly maxBytes: number;

  constructor(
    prisma: PrismaService,
    @Inject(OBJECT_STORAGE) storage: ObjectStorage,
    audit: AuditService,
    @Inject(APP_CONFIG) config: AppConfig,
  ) {
    this.prisma = prisma;
    this.storage = storage;
    this.audit = audit;
    this.maxBytes = config.media.maxBytes;
  }

  /**
   * Stores an image. Type and dimensions come from the bytes (never the name or Content-Type), so a
   * script renamed to .jpg is refused. The object is written before the row: a failed write leaves no
   * row pointing at nothing; a failed insert leaves an orphan object, which is harmless.
   */
  async upload(
    principal: Principal,
    context: RequestContext,
    input: { bytes: unknown; fileName?: string; altText?: string },
  ): Promise<MediaView> {
    if (!Buffer.isBuffer(input.bytes) || input.bytes.length === 0) {
      throw invalidFields({ file: "Attach an image (JPEG, PNG or WebP)." });
    }
    const bytes = input.bytes;
    if (bytes.length > this.maxBytes) throw new ApiException(ErrorCode.PAYLOAD_TOO_LARGE);
    const sniffed = sniffImage(bytes);
    if (!sniffed.ok) {
      throw invalidFields({
        file:
          sniffed.reason === "UNSUPPORTED_TYPE"
            ? "Only JPEG, PNG and WebP images are accepted."
            : "The image dimensions are not acceptable (at most 12000 px a side and 50 megapixels).",
      });
    }
    const { image } = sniffed;
    const now = new Date();
    const id = randomUUID();
    const key = `images/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, "0")}/${id}.${image.extension}`;
    await this.storage.put(key, bytes, image.mimeType);

    const row = await this.prisma.client.$transaction(async (tx) => {
      const created = await tx.mediaFile.create({
        data: {
          id,
          storageKey: key,
          mimeType: image.mimeType,
          byteSize: bytes.length,
          width: image.width,
          height: image.height,
          sha256: createHash("sha256").update(bytes).digest("hex"),
          originalName: cleanName(input.fileName, image.extension),
          altText: input.altText ?? null,
          uploadedById: principal.id,
        },
      });
      await this.audit.record(
        context,
        {
          action: "media.uploaded",
          targetType: "media",
          targetId: created.id,
          permissionKey: "media.upload",
          after: {
            mimeType: created.mimeType,
            byteSize: created.byteSize,
            width: created.width,
            height: created.height,
            originalName: created.originalName,
          },
        },
        tx,
      );
      return created;
    });
    return mediaView(row);
  }

  async list(query: PageQuery & { q?: string }) {
    const where = query.q ? { originalName: { contains: query.q, mode: "insensitive" as const } } : {};
    const [rows, total] = await Promise.all([
      this.prisma.client.mediaFile.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        ...pageWindow(query),
      }),
      this.prisma.client.mediaFile.count({ where }),
    ]);
    return { items: rows.map(mediaView), total };
  }

  async detail(id: string): Promise<MediaView> {
    const row = await this.prisma.client.mediaFile.findUnique({ where: { id } });
    if (!row) throw new ApiException(ErrorCode.NOT_FOUND);
    return mediaView(row);
  }

  async updateAltText(context: RequestContext, id: string, altText: string | null): Promise<MediaView> {
    return this.prisma.client.$transaction(async (tx) => {
      const before = await tx.mediaFile.findUnique({ where: { id } });
      if (!before) throw new ApiException(ErrorCode.NOT_FOUND);
      const row = await tx.mediaFile.update({ where: { id }, data: { altText } });
      await this.audit.record(
        context,
        {
          action: "media.alt_text_changed",
          targetType: "media",
          targetId: id,
          permissionKey: "media.upload",
          before: { altText: before.altText },
          after: { altText },
        },
        tx,
      );
      return mediaView(row);
    });
  }

  /** For other modules: every ID must be an existing image, else a 422 on the named field. */
  async assertExists(
    tx: PrismaTx,
    ids: readonly (string | null | undefined)[],
    field: string,
  ): Promise<void> {
    const wanted = [...new Set(ids.filter((id): id is string => typeof id === "string"))];
    if (wanted.length === 0) return;
    const found = await tx.mediaFile.count({ where: { id: { in: wanted } } });
    if (found !== wanted.length) throw invalidFields({ [field]: "Choose an image from the media library." });
  }

  /** Public delivery: the bytes and type of an image, or null. */
  async read(id: string): Promise<{ bytes: Buffer; mimeType: string; sha256: string } | null> {
    const row = await this.prisma.client.mediaFile.findUnique({ where: { id } });
    if (!row) return null;
    const bytes = await this.storage.get(row.storageKey);
    return bytes ? { bytes, mimeType: row.mimeType, sha256: row.sha256 } : null;
  }
}

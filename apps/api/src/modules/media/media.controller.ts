import { Body, Controller, Get, Param, Patch, Post, Query, Req, Res, StreamableFile } from "@nestjs/common";
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import type { Request, Response } from "express";
import { z } from "zod";

import {
  Ctx,
  CurrentPrincipal,
  type Principal,
  Public,
  type RequestContext,
  RequireAnyPermission,
  RequirePermission,
} from "../../common/auth/index.js";
import { ApiException, ApiResult, ErrorCode } from "../../common/http/index.js";
import { pageMeta, pageQuerySchema, searchSchema } from "../../common/pagination/index.js";
import { MediaService } from "./media.service.js";

const idParam = z.object({ id: z.uuid() });
const altText = z.string().trim().min(1).max(300);
const uploadQuery = z.object({
  fileName: z.string().trim().max(200).optional(),
  altText: altText.optional(),
});
const listQuery = pageQuerySchema.extend({ q: searchSchema });
const altBody = z.object({ altText: altText.nullable() });

/** Accepted request types for the raw upload body; the bytes are sniffed regardless (image-sniff.ts). */
export const MEDIA_UPLOAD_CONTENT_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/octet-stream",
];
export const MEDIA_UPLOAD_PATH = "/api/v1/admin/media";

@ApiTags("media")
@ApiBearerAuth("session")
@Controller({ path: "admin/media", version: "1" })
export class MediaController {
  private readonly media: MediaService;

  constructor(media: MediaService) {
    this.media = media;
  }

  @Post()
  @RequirePermission("media.upload")
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiConsumes(...MEDIA_UPLOAD_CONTENT_TYPES)
  @ApiOperation({
    summary: "Upload an image (raw bytes; JPEG, PNG or WebP, verified from the content)",
    description: "Send the file as the request body. `fileName` and `altText` go in the query string.",
  })
  upload(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Req() req: Request,
    @Query({ schema: uploadQuery }) query: z.output<typeof uploadQuery>,
  ) {
    return this.media.upload(principal, context, {
      bytes: req.body as unknown,
      fileName: query.fileName,
      altText: query.altText,
    });
  }

  @Get()
  @RequireAnyPermission("media.upload", "events.update", "cms.manage")
  @ApiOperation({ summary: "The media library, newest first" })
  async list(@Query({ schema: listQuery }) query: z.output<typeof listQuery>) {
    const { items, total } = await this.media.list(query);
    return new ApiResult(items, pageMeta(query, total));
  }

  @Get(":id")
  @RequireAnyPermission("media.upload", "events.update", "cms.manage")
  @ApiOperation({ summary: "One image's details" })
  detail(@Param({ schema: idParam }) params: z.output<typeof idParam>) {
    return this.media.detail(params.id);
  }

  @Patch(":id")
  @RequirePermission("media.upload")
  @ApiOperation({ summary: "Change an image's alt text" })
  updateAlt(
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: altBody }) body: z.output<typeof altBody>,
  ) {
    return this.media.updateAltText(context, params.id, body.altText);
  }
}

@ApiTags("public")
@Controller({ path: "public/media", version: "1" })
export class PublicMediaController {
  private readonly media: MediaService;

  constructor(media: MediaService) {
    this.media = media;
  }

  @Get(":id")
  @Public()
  @Throttle({ default: { limit: 600, ttl: 60_000 } })
  @ApiOperation({ summary: "Image bytes (cacheable; IDs are random and never reused)" })
  async file(
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const file = await this.media.read(params.id);
    if (!file) throw new ApiException(ErrorCode.NOT_FOUND);
    // An image never changes under its ID, so it may be cached for a long time; other sites (the
    // customer web) may embed it. nosniff and the API's CSP (default-src 'none') stay in force.
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    res.setHeader("ETag", `"${file.sha256}"`);
    return new StreamableFile(file.bytes, { type: file.mimeType, length: file.bytes.length });
  }
}

import { Body, Controller, Get, HttpCode, Param, Post, Put, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { z } from "zod";

import {
  Ctx,
  CurrentPrincipal,
  type Principal,
  type RequestContext,
  RequirePermission,
} from "../../common/auth/index.js";
import { ApiResult } from "../../common/http/index.js";
import { enumListFilter, pageMeta, pageQuerySchema } from "../../common/pagination/index.js";
import { CHANNELS, MESSAGE_STATUSES } from "./notification-catalog.js";
import { NotificationsService } from "./notifications.service.js";

const KEY = /^[a-z]+(\.[a-z_]+)+$/;
const templateParam = z.object({ key: z.string().regex(KEY).max(60), channel: z.enum(CHANNELS) });
const idParam = z.object({ id: z.uuid() });
const textSchema = z.object({
  subject: z.string().max(200).nullable().default(null),
  body: z.string().max(5_000),
});
const updateSchema = textSchema.extend({
  active: z.boolean(),
  dltTemplateId: z
    .string()
    .trim()
    .regex(/^[0-9]{10,30}$/, "10 to 30 digits")
    .nullable()
    .default(null),
  /** 0 when the template still has its default text. */
  version: z.number().int().min(0),
});
const versionSchema = z.object({ version: z.number().int().min(0) });
const cancelSchema = z.object({
  version: z.number().int().min(1),
  reason: z.string().trim().min(5).max(500),
});
const retrySchema = z.object({ version: z.number().int().min(1) });
const retryFailedSchema = z.object({ templateKey: z.string().regex(KEY).max(60).optional() });
const messageList = pageQuerySchema.extend({
  status: enumListFilter(MESSAGE_STATUSES),
  channel: enumListFilter(CHANNELS),
  templateKey: z.string().regex(KEY).max(60).optional(),
  recipient: z.string().trim().min(3).max(320).optional(),
  sourceType: z
    .string()
    .regex(/^[a-z_]{1,30}$/)
    .optional(),
  sourceId: z.string().trim().min(1).max(64).optional(),
});

@ApiTags("notifications")
@ApiBearerAuth("session")
@Controller({ path: "admin/notifications", version: "1" })
export class NotificationsController {
  private readonly notifications: NotificationsService;

  constructor(notifications: NotificationsService) {
    this.notifications = notifications;
  }

  @Get("templates")
  @RequirePermission("notifications.templates.read")
  @ApiOperation({ summary: "Every notification template and channel, with its status and lock reason" })
  templates() {
    return this.notifications.listTemplates();
  }

  @Get("templates/:key/:channel")
  @RequirePermission("notifications.templates.read")
  @ApiOperation({ summary: "A template's text, variables, defaults and an example preview" })
  template(@Param({ schema: templateParam }) params: z.output<typeof templateParam>) {
    return this.notifications.template(params.key, params.channel);
  }

  @Post("templates/:key/:channel/preview")
  @HttpCode(200)
  @RequirePermission("notifications.templates.read")
  @ApiOperation({ summary: "Render unsaved template text with example values and report problems" })
  preview(
    @Param({ schema: templateParam }) params: z.output<typeof templateParam>,
    @Body({ schema: textSchema }) body: z.output<typeof textSchema>,
  ) {
    return this.notifications.preview(params.key, params.channel, body);
  }

  @Put("templates/:key/:channel")
  @RequirePermission("notifications.templates.manage")
  @ApiOperation({ summary: "Edit a template's text and status (variables are fixed by the catalogue)" })
  update(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: templateParam }) params: z.output<typeof templateParam>,
    @Body({ schema: updateSchema }) body: z.output<typeof updateSchema>,
  ) {
    return this.notifications.updateTemplate(context, principal.id, params.key, params.channel, body);
  }

  @Post("templates/:key/:channel/reset")
  @HttpCode(200)
  @RequirePermission("notifications.templates.manage")
  @ApiOperation({ summary: "Drop the staff edit: the default text and status apply again" })
  reset(
    @Ctx() context: RequestContext,
    @Param({ schema: templateParam }) params: z.output<typeof templateParam>,
    @Body({ schema: versionSchema }) body: z.output<typeof versionSchema>,
  ) {
    return this.notifications.resetTemplate(context, params.key, params.channel, body.version);
  }

  @Get("messages")
  @RequirePermission("notifications.logs.read")
  @ApiOperation({ summary: "Notification log: every message with its delivery status (addresses masked)" })
  async messages(@Query({ schema: messageList }) query: z.output<typeof messageList>) {
    const { items, total } = await this.notifications.list(query);
    return new ApiResult(items, pageMeta(query, total));
  }

  @Get("monitoring")
  @RequirePermission("notifications.logs.read")
  @ApiOperation({ summary: "Delivery monitoring: last 24 hours by status and channel, backlog, errors" })
  monitoring() {
    return this.notifications.monitoring();
  }

  @Post("messages/retry-failed")
  @HttpCode(200)
  @RequirePermission("notifications.manage")
  @ApiOperation({ summary: "Requeue failed messages (at most 100; one-time links cannot be resent)" })
  retryFailed(
    @Ctx() context: RequestContext,
    @Body({ schema: retryFailedSchema }) body: z.output<typeof retryFailedSchema>,
  ) {
    return this.notifications.retryFailed(context, body.templateKey);
  }

  @Get("messages/:id")
  @RequirePermission("notifications.logs.read")
  @ApiOperation({ summary: "A message with every delivery attempt" })
  message(@Param({ schema: idParam }) params: z.output<typeof idParam>) {
    return this.notifications.detail(params.id);
  }

  @Post("messages/:id/retry")
  @HttpCode(200)
  @RequirePermission("notifications.manage")
  @ApiOperation({ summary: "Send a failed or cancelled message again" })
  retry(
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: retrySchema }) body: z.output<typeof retrySchema>,
  ) {
    return this.notifications.retry(context, params.id, body.version);
  }

  @Post("messages/:id/cancel")
  @HttpCode(200)
  @RequirePermission("notifications.manage")
  @ApiOperation({ summary: "Cancel a queued message" })
  cancel(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: cancelSchema }) body: z.output<typeof cancelSchema>,
  ) {
    return this.notifications.cancel(context, principal.id, params.id, body.version, body.reason);
  }
}

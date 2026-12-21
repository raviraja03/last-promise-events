import { Body, Controller, Get, HttpCode, Param, Post, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { z } from "zod";

import {
  Ctx,
  CurrentPrincipal,
  type Principal,
  type RequestContext,
  RequireAnyPermission,
  RequirePermission,
} from "../../common/auth/index.js";
import { ApiResult } from "../../common/http/index.js";
import { enumListFilter, pageMeta, pageQuerySchema, searchSchema } from "../../common/pagination/index.js";
import { CheckInService } from "./check-in.service.js";
import { CHECK_IN_METHODS, CHECK_IN_RESULTS, TICKET_STATUSES } from "./ticket-rules.js";
import { TicketsService } from "./tickets.service.js";

const idParam = z.object({ id: z.uuid() });
const eventParam = z.object({ eventId: z.uuid() });
const ticketList = pageQuerySchema.extend({
  q: searchSchema,
  eventId: z.uuid().optional(),
  orderId: z.uuid().optional(),
  status: enumListFilter(TICKET_STATUSES),
});
const changeSchema = z.object({
  reason: z.string().trim().min(5).max(500),
  version: z.number().int().min(1),
});
const scanSchema = z.object({
  /** The scanned QR payload (SCAN) or the printed ticket number (MANUAL). */
  code: z.string().trim().min(1).max(200),
  method: z.enum(CHECK_IN_METHODS).default("SCAN"),
});
const undoSchema = z.object({ reason: z.string().trim().min(5).max(500) });
const logList = pageQuerySchema.extend({
  result: enumListFilter(CHECK_IN_RESULTS),
  staffId: z.uuid().optional(),
});

/** A gate scans quickly, but a guessing loop is cut off (RISK-QR01; tokens are 256-bit anyway). */
const SCAN_LIMIT = { default: { limit: 120, ttl: 60_000 } };

@ApiTags("tickets")
@ApiBearerAuth("session")
@Controller({ path: "admin/tickets", version: "1" })
export class TicketsController {
  private readonly tickets: TicketsService;

  constructor(tickets: TicketsService) {
    this.tickets = tickets;
  }

  @Get()
  @RequirePermission("tickets.read")
  @ApiOperation({
    summary: "Issued tickets in scope (search ticket number, booking reference or holder name)",
  })
  async list(
    @CurrentPrincipal() principal: Principal,
    @Query({ schema: ticketList }) query: z.output<typeof ticketList>,
  ) {
    const { items, total } = await this.tickets.list(principal, query);
    return new ApiResult(items, pageMeta(query, total));
  }

  @Get(":id")
  @RequirePermission("tickets.read")
  @ApiOperation({ summary: "A ticket with its check-in history (no QR code)" })
  detail(
    @CurrentPrincipal() principal: Principal,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
  ) {
    return this.tickets.detail(principal, params.id);
  }

  @Get(":id/qr")
  @RequirePermission("tickets.qr.view")
  @ApiOperation({ summary: "The ticket's QR code (payload and SVG), to hand to the buyer; audited" })
  qr(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
  ) {
    return this.tickets.qr(principal, context, params.id);
  }

  @Post(":id/cancel")
  @HttpCode(200)
  @RequirePermission("tickets.cancel")
  @ApiOperation({ summary: "Void an unused ticket (no refund; the seat stays sold)" })
  cancel(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: changeSchema }) body: z.output<typeof changeSchema>,
  ) {
    return this.tickets.cancel(principal, context, params.id, body);
  }

  @Post(":id/reissue")
  @HttpCode(200)
  @RequirePermission("tickets.cancel")
  @ApiOperation({ summary: "Give an unused ticket a new QR code; the old code stops working" })
  reissue(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: changeSchema }) body: z.output<typeof changeSchema>,
  ) {
    return this.tickets.reissue(principal, context, params.id, body);
  }
}

@ApiTags("check-in")
@ApiBearerAuth("session")
@Controller({ path: "admin/check-in", version: "1" })
export class CheckInController {
  private readonly checkIns: CheckInService;

  constructor(checkIns: CheckInService) {
    this.checkIns = checkIns;
  }

  @Get("events")
  @RequireAnyPermission("checkin.scan", "checkin.read")
  @ApiOperation({ summary: "Events in scope whose gate is open or opens within a day, with live counts" })
  gateEvents(@CurrentPrincipal() principal: Principal) {
    return this.checkIns.gateEvents(principal);
  }

  @Get("reports")
  @RequirePermission("checkin.read")
  @ApiOperation({ summary: "Events in scope with tickets, latest first, with attendance counts" })
  reportEvents(@CurrentPrincipal() principal: Principal) {
    return this.checkIns.reportEvents(principal);
  }

  @Post("events/:eventId/scan")
  @HttpCode(200)
  @Throttle(SCAN_LIMIT)
  @RequirePermission("checkin.scan")
  @ApiOperation({
    summary:
      "Check a ticket in by QR payload or ticket number; always answers with the gate result (and logs it)",
  })
  scan(
    @CurrentPrincipal() principal: Principal,
    @Param({ schema: eventParam }) params: z.output<typeof eventParam>,
    @Body({ schema: scanSchema }) body: z.output<typeof scanSchema>,
  ) {
    return this.checkIns.checkIn(principal, { eventId: params.eventId, ...body });
  }

  @Get("events/:eventId/attendance")
  @RequirePermission("checkin.read")
  @ApiOperation({ summary: "Attendance report: totals, by ticket type, by hour, refused scans and staff" })
  attendance(
    @CurrentPrincipal() principal: Principal,
    @Param({ schema: eventParam }) params: z.output<typeof eventParam>,
  ) {
    return this.checkIns.attendance(principal, params.eventId);
  }

  @Get("events/:eventId/log")
  @RequirePermission("checkin.read")
  @ApiOperation({ summary: "The check-in log for one event, newest first" })
  async log(
    @CurrentPrincipal() principal: Principal,
    @Param({ schema: eventParam }) params: z.output<typeof eventParam>,
    @Query({ schema: logList }) query: z.output<typeof logList>,
  ) {
    const { items, total } = await this.checkIns.log(principal, params.eventId, query);
    return new ApiResult(items, pageMeta(query, total));
  }

  @Post("entries/:id/undo")
  @HttpCode(200)
  @RequirePermission("checkin.undo")
  @ApiOperation({ summary: "Undo a mistaken admission, with a reason; the ticket can be scanned again" })
  undo(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: undoSchema }) body: z.output<typeof undoSchema>,
  ) {
    return this.checkIns.undo(principal, context, params.id, body.reason);
  }
}

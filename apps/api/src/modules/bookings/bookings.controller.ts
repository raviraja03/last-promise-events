import { Body, Controller, Get, Headers, HttpCode, Param, Post, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from "@nestjs/swagger";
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
import { enumListFilter, pageMeta, pageQuerySchema, searchSchema } from "../../common/pagination/index.js";
import {
  BOOKING_CHANNELS,
  BOOKING_STATUSES,
  MAX_TICKETS_PER_BOOKING,
  REFERENCE_PATTERN,
} from "./booking-rules.js";
import { BookingsService } from "./bookings.service.js";

const MINUTE = 60_000;
const CREATE_LIMIT = { default: { limit: 10, ttl: MINUTE } };
const READ_LIMIT = { default: { limit: 60, ttl: MINUTE } };
const ACTION_LIMIT = { default: { limit: 20, ttl: MINUTE } };

const idParam = z.object({ id: z.uuid() });
const referenceParam = z.object({
  reference: z
    .string()
    .trim()
    .transform((value) => value.toUpperCase())
    .pipe(z.string().regex(REFERENCE_PATTERN)),
});

const bookingSchema = z.object({
  eventId: z.uuid(),
  buyer: z.object({
    name: z.string().trim().min(2).max(160),
    email: z.email().max(320),
    phone: z.string().trim().min(8).max(20),
  }),
  items: z
    .array(
      z.object({
        ticketTypeId: z.uuid(),
        quantity: z.number().int().min(1).max(MAX_TICKETS_PER_BOOKING),
      }),
    )
    .min(1)
    .max(10),
});
const staffBookingSchema = bookingSchema.extend({
  /** The admin form sends a fresh key per form, so a double submit never books twice. */
  idempotencyKey: z.string().trim().min(8).max(128),
});

const listSchema = pageQuerySchema.extend({
  q: searchSchema,
  status: enumListFilter(BOOKING_STATUSES),
  channel: enumListFilter(BOOKING_CHANNELS),
  eventId: z.uuid().optional(),
  createdFrom: z.iso.datetime({ offset: true }).optional(),
  createdTo: z.iso.datetime({ offset: true }).optional(),
});
const cancelSchema = z.object({
  reason: z.string().trim().min(5).max(500),
  version: z.number().int().min(1),
});

/** Guest checkout on the website (D25): no account; the booking reference plus its access token. */
@ApiTags("bookings")
@Controller({ path: "public/bookings", version: "1" })
export class PublicBookingsController {
  private readonly bookings: BookingsService;

  constructor(bookings: BookingsService) {
    this.bookings = bookings;
  }

  @Post()
  @Public()
  @Throttle(CREATE_LIMIT)
  @ApiHeader({
    name: "Idempotency-Key",
    required: true,
    description: "A fresh random key per booking attempt",
  })
  @ApiOperation({
    summary:
      "Hold seats and create a booking awaiting payment; returns the access token and the gateway checkout",
  })
  create(
    @Ctx() context: RequestContext,
    @Headers("idempotency-key") idempotencyKey: string | undefined,
    @Body({ schema: bookingSchema }) body: z.output<typeof bookingSchema>,
  ) {
    return this.bookings.createPublic(context, idempotencyKey, body);
  }

  @Get(":reference")
  @Public()
  @Throttle(READ_LIMIT)
  @ApiHeader({ name: "X-Booking-Token", required: true })
  @ApiOperation({ summary: "The buyer's booking: status, tickets, totals and hold expiry" })
  detail(
    @Param({ schema: referenceParam }) params: z.output<typeof referenceParam>,
    @Headers("x-booking-token") token: string | undefined,
  ) {
    return this.bookings.publicDetail(params.reference, token);
  }

  @Get(":reference/tickets")
  @Public()
  @Throttle(READ_LIMIT)
  @ApiHeader({ name: "X-Booking-Token", required: true })
  @ApiOperation({
    summary: "The buyer's tickets with QR codes (one per seat, issued when the booking is confirmed)",
  })
  tickets(
    @Param({ schema: referenceParam }) params: z.output<typeof referenceParam>,
    @Headers("x-booking-token") token: string | undefined,
  ) {
    return this.bookings.publicTickets(params.reference, token);
  }

  @Post(":reference/checkout")
  @Public()
  @HttpCode(200)
  @Throttle(ACTION_LIMIT)
  @ApiHeader({ name: "X-Booking-Token", required: true })
  @ApiOperation({
    summary: "The gateway checkout for a booking awaiting payment (also to retry a failed payment)",
  })
  checkout(
    @Ctx() context: RequestContext,
    @Param({ schema: referenceParam }) params: z.output<typeof referenceParam>,
    @Headers("x-booking-token") token: string | undefined,
  ) {
    return this.bookings.publicCheckout(context, params.reference, token);
  }

  @Post(":reference/cancel")
  @Public()
  @HttpCode(200)
  @Throttle(ACTION_LIMIT)
  @ApiHeader({ name: "X-Booking-Token", required: true })
  @ApiOperation({ summary: "Cancel a booking that is still awaiting payment (releases the seats)" })
  cancel(
    @Ctx() context: RequestContext,
    @Param({ schema: referenceParam }) params: z.output<typeof referenceParam>,
    @Headers("x-booking-token") token: string | undefined,
  ) {
    return this.bookings.publicCancel(context, params.reference, token);
  }
}

@ApiTags("bookings")
@ApiBearerAuth("session")
@Controller({ path: "admin/bookings", version: "1" })
export class BookingsController {
  private readonly bookings: BookingsService;

  constructor(bookings: BookingsService) {
    this.bookings = bookings;
  }

  @Get()
  @RequirePermission("bookings.read")
  @ApiOperation({
    summary: "Bookings in scope, newest first (search reference, buyer name, e-mail or phone)",
  })
  async list(
    @CurrentPrincipal() principal: Principal,
    @Query({ schema: listSchema }) query: z.output<typeof listSchema>,
  ) {
    const { items, total } = await this.bookings.list(principal, {
      ...query,
      createdFrom: query.createdFrom ? new Date(query.createdFrom) : undefined,
      createdTo: query.createdTo ? new Date(query.createdTo) : undefined,
    });
    return new ApiResult(items, pageMeta(query, total));
  }

  @Get("bookable-events")
  @RequirePermission("bookings.create")
  @ApiOperation({ summary: "Published, upcoming events in scope with ticket types and seats left" })
  bookableEvents(@CurrentPrincipal() principal: Principal) {
    return this.bookings.bookableEvents(principal);
  }

  @Post()
  @RequirePermission("bookings.create")
  @ApiOperation({ summary: "Book on a buyer's behalf (holds seats; same rules as the website)" })
  create(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Body({ schema: staffBookingSchema }) body: z.output<typeof staffBookingSchema>,
  ) {
    const { idempotencyKey, ...input } = body;
    return this.bookings.createForStaff(principal, context, idempotencyKey, input);
  }

  @Post("expire-holds")
  @HttpCode(200)
  @RequirePermission("bookings.manage")
  @ApiOperation({ summary: "Expire overdue holds now (the sweeper also does this every minute)" })
  async expireHolds(@Ctx() context: RequestContext) {
    return { expired: await this.bookings.expireDue(context, 500) };
  }

  @Get(":id")
  @RequirePermission("bookings.read")
  @ApiOperation({ summary: "A booking with tickets, holds and status history (payments with payments.read)" })
  detail(
    @CurrentPrincipal() principal: Principal,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
  ) {
    return this.bookings.detail(principal, params.id);
  }

  @Post(":id/cancel")
  @HttpCode(200)
  @RequirePermission("bookings.manage")
  @ApiOperation({ summary: "Cancel an unpaid or free booking (paid bookings need a refund: D11)" })
  cancel(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: cancelSchema }) body: z.output<typeof cancelSchema>,
  ) {
    return this.bookings.cancelByStaff(principal, context, params.id, body);
  }
}

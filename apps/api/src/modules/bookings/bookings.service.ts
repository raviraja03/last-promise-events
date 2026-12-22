import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";

import type { Principal, RequestContext } from "../../common/auth/index.js";
import {
  ApiException,
  ErrorCode,
  invalidFields,
  invalidTransition,
  isUniqueViolation,
  staleVersion,
} from "../../common/http/index.js";
import { type PageQuery, pageWindow } from "../../common/pagination/index.js";
import { normaliseEmail, normalisePhone } from "../../common/text/index.js";
import { APP_CONFIG, type AppConfig } from "../../config/index.js";
import { type Prisma, PrismaService, type PrismaTx } from "../../infrastructure/prisma/index.js";
import { SecurityService } from "../../infrastructure/security/index.js";
import { AuditService } from "../audit/index.js";
import {
  type BookableEvent,
  type EventSummary,
  eventScopeWhere,
  type InventoryLine,
  TicketInventoryService,
} from "../events/index.js";
import { NotificationsService } from "../notifications/index.js";
import {
  type CaptureResult,
  type CheckoutDetails,
  PaymentOutcomes,
  PaymentsService,
} from "../payments/index.js";
import { AuthzService } from "../rbac/index.js";
import { TicketsService } from "../tickets/index.js";
import { StaffAccountsService } from "../users/index.js";
import { formatEventStart, formatRupees } from "./booking-messages.js";
import {
  AWAITING,
  type BookingChannel,
  type BookingStatus,
  type HistoryActor,
  idempotencyKeyHash,
  isAwaiting,
  MAX_TICKETS_PER_BOOKING,
  newBookingReference,
  requestHash,
} from "./booking-rules.js";

export interface BookingInput {
  readonly eventId: string;
  readonly buyer: { readonly name: string; readonly email: string; readonly phone: string };
  readonly items: readonly { readonly ticketTypeId: string; readonly quantity: number }[];
}

export interface BookingListQuery extends PageQuery {
  q?: string;
  status?: BookingStatus[];
  channel?: BookingChannel[];
  eventId?: string;
  createdFrom?: Date;
  createdTo?: Date;
}

/** Who is booking: a guest on the website, or a staff member on the buyer's behalf. */
type Caller = { channel: "WEB" } | { channel: "STAFF"; principal: Principal };

const WITH_LINES = {
  items: { orderBy: [{ ticketTypeName: "asc" as const }, { id: "asc" as const }] },
  holds: { orderBy: [{ createdAt: "asc" as const }, { id: "asc" as const }] },
};
type OrderRow = Prisma.TicketOrderGetPayload<{ include: typeof WITH_LINES }>;

const SYSTEM_CONTEXT = (purpose: string): RequestContext => ({
  requestId: `system:${purpose}`,
  ip: undefined,
  userAgent: undefined,
  actorId: undefined,
  actorRoleKeys: [],
});

/** A webhook carries no caller; booking changes it causes are audited as the gateway's. */
const GATEWAY_CONTEXT = SYSTEM_CONTEXT("payment-gateway");

const REFERENCE_ATTEMPTS = 3;

function conflict(code: string, message: string, path = "booking"): ApiException {
  return new ApiException(ErrorCode.CONFLICT, { message, details: [{ path, message, code }] });
}

const linesOf = (rows: readonly { ticketTypeId: string; quantity: number }[]): InventoryLine[] =>
  rows.map((row) => ({ ticketTypeId: row.ticketTypeId, quantity: row.quantity }));

/** What the tickets module needs to issue a confirmed booking's tickets (one per seat, D26). */
function issueInputOf(
  order: Prisma.TicketOrderGetPayload<object>,
  items: readonly { ticketTypeId: string; ticketTypeName: string; quantity: number }[] = (order as OrderRow)
    .items,
) {
  return {
    orderId: order.id,
    reference: order.reference,
    eventId: order.eventId,
    holderName: order.buyerName,
    items: items.map((item) => ({
      ticketTypeId: item.ticketTypeId,
      ticketTypeName: item.ticketTypeName,
      quantity: item.quantity,
    })),
  };
}

function eventView(event: EventSummary | undefined) {
  return event
    ? {
        id: event.id,
        title: event.title,
        slug: event.slug,
        startsAt: event.startsAt,
        endsAt: event.endsAt,
        timezone: event.timezone,
        cityId: event.cityId,
      }
    : null;
}

function itemView(row: OrderRow["items"][number]) {
  return {
    ticketTypeId: row.ticketTypeId,
    ticketTypeName: row.ticketTypeName,
    ticketKind: row.ticketKind,
    unitPriceMinor: Number(row.unitPriceMinor),
    quantity: row.quantity,
    lineTotalMinor: Number(row.lineTotalMinor),
  };
}

/** What a buyer may see about their own booking. */
function publicView(row: OrderRow, event: EventSummary | undefined) {
  return {
    reference: row.reference,
    status: row.status,
    event: eventView(event),
    buyer: { name: row.buyerName, email: row.buyerEmail, phone: row.buyerPhone },
    items: row.items.map(itemView),
    ticketCount: row.ticketCount,
    subtotalMinor: Number(row.subtotalMinor),
    feeMinor: Number(row.feeMinor),
    taxMinor: Number(row.taxMinor),
    totalMinor: Number(row.totalMinor),
    currency: row.currency,
    pricingProvisional: row.pricingProvisional,
    holdExpiresAt: isAwaiting(row.status) ? row.holdExpiresAt : null,
    confirmedAt: row.confirmedAt,
    cancelledAt: row.cancelledAt,
    expiredAt: row.expiredAt,
    createdAt: row.createdAt,
  };
}

function staffView(row: Prisma.TicketOrderGetPayload<object>, event: EventSummary | undefined) {
  return {
    id: row.id,
    reference: row.reference,
    eventId: row.eventId,
    event: eventView(event),
    status: row.status,
    channel: row.channel,
    buyerName: row.buyerName,
    buyerEmail: row.buyerEmail,
    buyerPhone: row.buyerPhone,
    ticketCount: row.ticketCount,
    subtotalMinor: Number(row.subtotalMinor),
    feeMinor: Number(row.feeMinor),
    taxMinor: Number(row.taxMinor),
    totalMinor: Number(row.totalMinor),
    currency: row.currency,
    pricingProvisional: row.pricingProvisional,
    holdExpiresAt: row.holdExpiresAt,
    confirmedAt: row.confirmedAt,
    cancelledAt: row.cancelledAt,
    expiredAt: row.expiredAt,
    cancelReason: row.cancelReason,
    createdByStaffId: row.createdByStaffId,
    version: row.version,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/** The audit snapshot of an order (buyer contact details stay out of the audit trail). */
function snapshot(row: Prisma.TicketOrderGetPayload<object>): Record<string, unknown> {
  return {
    reference: row.reference,
    eventId: row.eventId,
    status: row.status,
    channel: row.channel,
    ticketCount: row.ticketCount,
    totalMinor: Number(row.totalMinor),
    holdExpiresAt: row.holdExpiresAt,
    version: row.version,
  };
}

/**
 * Ticket bookings (Phase 7, D25): guest checkout on the website and staff bookings on a buyer's behalf.
 * A booking holds seats for a short time (BOOKING_HOLD_MINUTES) while the buyer pays; the payment
 * gateway's verified webhook, never the browser, confirms it. Seats are counted on ticket_types by the
 * events module (TicketInventoryService) under a CHECK constraint, so the database refuses to oversell.
 *
 * Locks: an order row is locked (FOR UPDATE) for every status change. The payment path locks the payment
 * row first and the order second; nothing here locks a payment, so the two never wait on each other in a
 * cycle.
 */
export interface BookingSupportContext {
  readonly orderId: string;
  readonly reference: string;
  readonly eventId: string;
  readonly buyerName: string;
  readonly buyerEmail: string;
  readonly buyerPhone: string;
}

@Injectable()
export class BookingsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(BookingsService.name);
  private readonly prisma: PrismaService;
  private readonly config: AppConfig;
  private readonly inventory: TicketInventoryService;
  private readonly payments: PaymentsService;
  private readonly outcomes: PaymentOutcomes;
  private readonly audit: AuditService;
  private readonly authz: AuthzService;
  private readonly staff: StaffAccountsService;
  private readonly security: SecurityService;
  private readonly tickets: TicketsService;
  private readonly notifications: NotificationsService;
  private sweeper: NodeJS.Timeout | null = null;

  constructor(
    prisma: PrismaService,
    @Inject(APP_CONFIG) config: AppConfig,
    inventory: TicketInventoryService,
    payments: PaymentsService,
    outcomes: PaymentOutcomes,
    audit: AuditService,
    authz: AuthzService,
    staff: StaffAccountsService,
    security: SecurityService,
    tickets: TicketsService,
    notifications: NotificationsService,
  ) {
    this.prisma = prisma;
    this.config = config;
    this.inventory = inventory;
    this.payments = payments;
    this.outcomes = outcomes;
    this.audit = audit;
    this.authz = authz;
    this.staff = staff;
    this.security = security;
    this.tickets = tickets;
    this.notifications = notifications;
  }

  onModuleInit(): void {
    this.outcomes.register({
      onCaptured: (tx, input) => this.onCaptured(tx, input.orderId),
      onFailed: (tx, input) => this.onFailed(tx, input.orderId, input.reason),
    });
    const seconds = this.config.booking.sweepIntervalSeconds;
    // The worker process sweeps when the roles are split (D30).
    if (seconds > 0 && this.config.role !== "api") {
      this.sweeper = setInterval(() => {
        this.expireDue(SYSTEM_CONTEXT("hold-sweeper"), 200)
          .then(() => this.remindDue(new Date(), 200))
          .catch((error: unknown) =>
            this.logger.error(`Hold sweep failed: ${error instanceof Error ? error.message : String(error)}`),
          );
      }, seconds * 1000);
      this.sweeper.unref();
    }
  }

  onModuleDestroy(): void {
    if (this.sweeper) clearInterval(this.sweeper);
    this.sweeper = null;
  }

  // ─── Public (guest buyers) ────────────────────────────────────────────────────────────────────────

  /** Guest checkout. Returns the access token the buyer needs for every later call. */
  async createPublic(context: RequestContext, idempotencyKey: string | undefined, input: BookingInput) {
    const { order, replayed } = await this.create(context, { channel: "WEB" }, idempotencyKey, input);
    return this.publicResult(context, order, replayed);
  }

  async publicDetail(reference: string, token: string | undefined) {
    const order = await this.fresh(await this.byToken(reference, token));
    const events = await this.inventory.summaries([order.eventId]);
    return publicView(order, events.get(order.eventId));
  }

  /** The gateway checkout for a booking awaiting payment (created on first use; a retry reuses it). */
  async publicCheckout(context: RequestContext, reference: string, token: string | undefined) {
    const order = await this.fresh(await this.byToken(reference, token));
    if (!isAwaiting(order.status) || order.totalMinor === 0n)
      throw invalidTransition(order.status, "checkout");
    return this.payments.ensureCheckout(context, {
      id: order.id,
      reference: order.reference,
      amountMinor: Number(order.totalMinor),
      currency: "INR",
    });
  }

  async publicCancel(context: RequestContext, reference: string, token: string | undefined) {
    const order = await this.byToken(reference, token);
    const cancelled = await this.cancelIn(context, order.id, {
      actor: "BUYER",
      reason: "Cancelled by the buyer.",
    });
    const events = await this.inventory.summaries([cancelled.eventId]);
    return publicView(cancelled, events.get(cancelled.eventId));
  }

  /** The buyer's tickets with QR codes, once the booking is confirmed (D26). */
  async publicTickets(reference: string, token: string | undefined) {
    const order = await this.byToken(reference, token);
    return { status: order.status, tickets: await this.tickets.forBuyer(order.id) };
  }

  // ─── For the support module (D27) ───────────────────────────────────────────────────────────────

  /**
   * The booking a buyer's support request is about, proven by its access token (the booking link).
   * Returns the buyer's details so the request needs no form. Unknown and wrong-token look the same.
   */
  async supportContextForBuyer(reference: string, token: string | undefined): Promise<BookingSupportContext> {
    const order = await this.byToken(reference, token);
    return {
      orderId: order.id,
      reference: order.reference,
      eventId: order.eventId,
      buyerName: order.buyerName,
      buyerEmail: order.buyerEmail,
      buyerPhone: order.buyerPhone,
    };
  }

  /**
   * A booking that staff link to a support ticket by its reference. Only the link: staff enter the
   * customer's details themselves, so support.tickets.create never reveals a buyer's contact details.
   */
  async supportLinkForStaff(
    reference: string,
  ): Promise<{ orderId: string; reference: string; eventId: string } | null> {
    const order = await this.prisma.client.ticketOrder.findUnique({
      where: { reference },
      select: { id: true, reference: true, eventId: true },
    });
    return order ? { orderId: order.id, reference: order.reference, eventId: order.eventId } : null;
  }

  private async byToken(reference: string, token: string | undefined): Promise<OrderRow> {
    const order = await this.prisma.client.ticketOrder.findUnique({
      where: { reference },
      include: WITH_LINES,
    });
    // A wrong token and an unknown reference look the same: a booking's existence is not revealed.
    if (!order || !this.security.verifyBookingAccessToken(order.id, token))
      throw new ApiException(ErrorCode.NOT_FOUND);
    return order;
  }

  private async publicResult(context: RequestContext, order: OrderRow, replayed: boolean) {
    const events = await this.inventory.summaries([order.eventId]);
    return {
      booking: publicView(order, events.get(order.eventId)),
      accessToken: this.security.bookingAccessToken(order.id),
      checkout: await this.checkoutFor(context, order),
      replayed,
    };
  }

  /** The gateway order is created after the booking commits; a gateway failure leaves the booking held. */
  private async checkoutFor(context: RequestContext, order: OrderRow): Promise<CheckoutDetails | null> {
    if (!isAwaiting(order.status) || order.totalMinor === 0n) return null;
    try {
      return await this.payments.ensureCheckout(context, {
        id: order.id,
        reference: order.reference,
        amountMinor: Number(order.totalMinor),
        currency: "INR",
      });
    } catch (error) {
      this.logger.warn(
        `Checkout for ${order.reference} not created yet: ${error instanceof Error ? error.message : String(error)}`,
      );
      return null;
    }
  }

  // ─── Staff ────────────────────────────────────────────────────────────────────────────────────────

  async createForStaff(
    principal: Principal,
    context: RequestContext,
    idempotencyKey: string,
    input: BookingInput,
  ) {
    const { order, replayed } = await this.create(
      context,
      { channel: "STAFF", principal },
      idempotencyKey,
      input,
    );
    const checkout = await this.checkoutFor(context, order);
    return { ...(await this.staffDetailOf(principal, order)), checkout, replayed };
  }

  /** Published, not-ended events in the caller's bookings.create scope, with live availability. */
  async bookableEvents(principal: Principal) {
    const where = eventScopeWhere(this.authz.scopeFilter(principal, "bookings.create"));
    const events = await this.inventory.upcomingBookable(where, new Date());
    return events.map((event) => ({
      ...eventView(event),
      ticketTypes: event.ticketTypes
        .filter((type) => type.isActive)
        .map((type) => ({
          id: type.id,
          name: type.name,
          kind: type.kind,
          priceMinor: Number(type.priceMinor),
          currency: type.currency,
          available: type.capacity - type.heldCount - type.soldCount,
          minPerOrder: type.minPerOrder,
          maxPerOrder: type.maxPerOrder,
          salesStartAt: type.salesStartAt,
          salesEndAt: type.salesEndAt,
        })),
    }));
  }

  async list(principal: Principal, query: BookingListQuery) {
    const scope = eventScopeWhere(this.authz.scopeFilter(principal, "bookings.read"));
    const parts: Prisma.TicketOrderWhereInput[] = [];
    if (Object.keys(scope).length > 0) parts.push({ eventId: { in: await this.inventory.idsWhere(scope) } });
    if (query.eventId) parts.push({ eventId: query.eventId });
    if (query.status?.length) parts.push({ status: { in: query.status } });
    if (query.channel?.length) parts.push({ channel: { in: query.channel } });
    if (query.createdFrom) parts.push({ createdAt: { gte: query.createdFrom } });
    if (query.createdTo) parts.push({ createdAt: { lt: query.createdTo } });
    if (query.q) {
      const q = query.q.trim();
      // Phone search only for phone-shaped text (no letters, at least 4 digits): a reference such
      // as LPB-BTMXKJ4F must not become "phone contains 4" and match unrelated bookings (Phase 12).
      const digits = q.replace(/[^\d+]/g, "");
      const phoneShaped = /^[\d\s()+-]+$/.test(q) && digits.replace(/\D/g, "").length >= 4;
      parts.push({
        OR: [
          { reference: { equals: q.toUpperCase() } },
          { buyerEmailNormalized: { contains: q.toLowerCase() } },
          ...(phoneShaped ? [{ buyerPhone: { contains: digits } }] : []),
          { buyerName: { contains: q, mode: "insensitive" } },
        ],
      });
    }
    const where: Prisma.TicketOrderWhereInput = { AND: parts };
    const [rows, total] = await Promise.all([
      this.prisma.client.ticketOrder.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        ...pageWindow(query),
      }),
      this.prisma.client.ticketOrder.count({ where }),
    ]);
    const events = await this.inventory.summaries(rows.map((row) => row.eventId));
    return { items: rows.map((row) => staffView(row, events.get(row.eventId))), total };
  }

  async detail(principal: Principal, id: string) {
    const order = await this.loadScoped(principal, id, "bookings.read");
    return this.staffDetailOf(principal, await this.fresh(order));
  }

  async cancelByStaff(
    principal: Principal,
    context: RequestContext,
    id: string,
    input: { reason: string; version: number },
  ) {
    await this.loadScoped(principal, id, "bookings.manage");
    const order = await this.cancelIn(context, id, {
      actor: "STAFF",
      staffId: principal.id,
      reason: input.reason,
      version: input.version,
    });
    return this.staffDetailOf(principal, order);
  }

  private async loadScoped(principal: Principal, id: string, permission: string): Promise<OrderRow> {
    const order = await this.prisma.client.ticketOrder.findUnique({ where: { id }, include: WITH_LINES });
    if (!order) throw new ApiException(ErrorCode.NOT_FOUND);
    const event = (await this.inventory.summaries([order.eventId])).get(order.eventId);
    const resource = { cityId: event?.cityId ?? null, eventId: order.eventId };
    this.authz.assertScope(principal, "bookings.read", resource);
    if (permission !== "bookings.read") this.authz.assertScope(principal, permission, resource);
    return order;
  }

  private async staffDetailOf(principal: Principal, order: OrderRow) {
    const [events, history] = await Promise.all([
      this.inventory.summaries([order.eventId]),
      this.prisma.client.ticketOrderStatusHistory.findMany({
        where: { orderId: order.id },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      }),
    ]);
    const names = await this.staff.namesOf([order.createdByStaffId]);
    const canSeePayments = this.authz.decide(principal, "payments.read").allowed;
    const event = events.get(order.eventId);
    const canSeeTickets = this.authz.decide(principal, "tickets.read", {
      cityId: event?.cityId ?? null,
      eventId: order.eventId,
    }).allowed;
    return {
      ...staffView(order, events.get(order.eventId)),
      createdByName: order.createdByStaffId ? (names.get(order.createdByStaffId) ?? null) : null,
      items: order.items.map(itemView),
      holds: order.holds.map((hold) => ({
        ticketTypeId: hold.ticketTypeId,
        quantity: hold.quantity,
        status: hold.status,
        expiresAt: hold.expiresAt,
        closedAt: hold.closedAt,
      })),
      history: await this.staff.withActorNames(
        history.map((row) => ({
          fromStatus: row.fromStatus,
          toStatus: row.toStatus,
          actorType: row.actorType,
          actorStaffId: row.actorStaffId,
          reason: row.reason,
          createdAt: row.createdAt,
        })),
      ),
      // Payment details are finance data (D25.6): only with payments.read.
      payments: canSeePayments ? await this.payments.forOrder(order.id) : null,
      // Issued tickets (D26): numbers and statuses only, with tickets.read for the event.
      tickets: canSeeTickets ? await this.tickets.summaryForOrder(order.id) : null,
    };
  }

  // ─── Creation ─────────────────────────────────────────────────────────────────────────────────────

  private async create(
    context: RequestContext,
    caller: Caller,
    idempotencyKey: string | undefined,
    input: BookingInput,
  ): Promise<{ order: OrderRow; replayed: boolean }> {
    const key = idempotencyKey?.trim();
    if (!key || key.length < 8 || key.length > 128 || !/^[\x21-\x7e]+$/.test(key)) {
      throw new ApiException(ErrorCode.IDEMPOTENCY_KEY_REQUIRED);
    }
    const buyerEmail = input.buyer.email.trim();
    const buyerEmailNormalized = normaliseEmail(buyerEmail);
    const buyerPhone = normalisePhone(input.buyer.phone);
    if (!buyerPhone) throw invalidFields({ "buyer.phone": "Enter the phone number with its country code." });
    const buyerName = input.buyer.name.trim().replace(/\s+/g, " ");
    const keyHash = idempotencyKeyHash(
      caller.channel,
      caller.channel === "STAFF" ? caller.principal.id : "guest",
      key,
    );
    const hash = requestHash({
      eventId: input.eventId,
      buyerName,
      buyerEmail: buyerEmailNormalized,
      buyerPhone,
      items: input.items,
    });

    const replay = await this.replayOf(keyHash, hash);
    if (replay) return { order: replay, replayed: true };

    this.assertItemShape(input.items);
    // A buyer whose earlier hold has run out may book again straight away.
    await this.expireOverdueFor(context, input.eventId, buyerEmailNormalized, buyerPhone);

    for (let attempt = 1; ; attempt += 1) {
      try {
        const order = await this.prisma.client.$transaction((tx) =>
          this.createIn(tx, context, caller, {
            ...input,
            buyerName,
            buyerEmail,
            buyerEmailNormalized,
            buyerPhone,
            keyHash,
            hash,
          }),
        );
        return { order, replayed: false };
      } catch (error) {
        if (!isUniqueViolation(error)) throw error;
        const winner = await this.replayOf(keyHash, hash);
        if (winner) return { order: winner, replayed: true };
        const open = await this.prisma.client.ticketOrder.findFirst({
          where: {
            eventId: input.eventId,
            status: { in: [...AWAITING] },
            OR: [{ buyerEmailNormalized }, { buyerPhone }],
          },
          select: { id: true },
        });
        if (open) {
          throw conflict(
            "ACTIVE_BOOKING_EXISTS",
            "This buyer already has a booking awaiting payment for this event. Pay for it or cancel it first.",
          );
        }
        if (attempt >= REFERENCE_ATTEMPTS) throw error;
      }
    }
  }

  /** The order an Idempotency-Key already created, if the request is the same (409 if it is not). */
  private async replayOf(keyHash: string, hash: string): Promise<OrderRow | null> {
    const existing = await this.prisma.client.ticketOrder.findUnique({
      where: { idempotencyKeyHash: keyHash },
      include: WITH_LINES,
    });
    if (!existing) return null;
    if (existing.requestHash !== hash) {
      throw conflict(
        "IDEMPOTENCY_KEY_REUSED",
        "This Idempotency-Key was already used for a different booking request.",
        "Idempotency-Key",
      );
    }
    return existing;
  }

  private assertItemShape(items: BookingInput["items"]): void {
    const fields: Record<string, string> = {};
    const seen = new Set<string>();
    items.forEach((item, index) => {
      if (seen.has(item.ticketTypeId))
        fields[`items.${index}.ticketTypeId`] = "Each ticket type may appear once.";
      seen.add(item.ticketTypeId);
    });
    const count = items.reduce((sum, item) => sum + item.quantity, 0);
    if (count > MAX_TICKETS_PER_BOOKING) {
      fields.items = `A booking can have at most ${MAX_TICKETS_PER_BOOKING} tickets.`;
    }
    if (Object.keys(fields).length > 0) throw invalidFields(fields);
  }

  private async createIn(
    tx: PrismaTx,
    context: RequestContext,
    caller: Caller,
    input: BookingInput & {
      buyerName: string;
      buyerEmail: string;
      buyerEmailNormalized: string;
      buyerPhone: string;
      keyHash: string;
      hash: string;
    },
  ): Promise<OrderRow> {
    const now = new Date();
    const event = await this.inventory.bookable(tx, input.eventId);
    // Unpublished events do not exist for guests; staff see the same answer outside their scope.
    if (!event || (caller.channel === "WEB" && event.status !== "PUBLISHED")) {
      throw new ApiException(ErrorCode.NOT_FOUND, { message: "This event is not available." });
    }
    if (caller.channel === "STAFF") {
      this.authz.assertScope(caller.principal, "bookings.create", {
        cityId: event.cityId,
        eventId: event.id,
      });
    }
    if (event.status !== "PUBLISHED")
      throw conflict("EVENT_NOT_ON_SALE", "This event is not published.", "eventId");
    if (event.endsAt <= now) throw conflict("EVENT_ENDED", "This event has ended.", "eventId");

    const priced = this.price(event, input.items, caller, now);
    const ticketCount = priced.reduce((sum, line) => sum + line.quantity, 0);
    const subtotal = priced.reduce((sum, line) => sum + line.lineTotal, 0n);
    const free = subtotal === 0n;

    const { soldOut } = await this.inventory.hold(tx, linesOf(priced));
    if (soldOut) {
      const index = input.items.findIndex((item) => item.ticketTypeId === soldOut);
      const name = priced.find((line) => line.ticketTypeId === soldOut)?.name ?? "This ticket type";
      throw new ApiException(ErrorCode.SOLD_OUT, {
        message: `${name} does not have enough seats left.`,
        details: [{ path: `items.${index}.quantity`, message: "Not enough seats left.", code: "SOLD_OUT" }],
      });
    }
    // A free booking has nothing to pay: its seats are sold at once.
    if (free) await this.inventory.convert(tx, linesOf(priced));

    const holdExpiresAt = new Date(now.getTime() + this.config.booking.holdMinutes * 60_000);
    const status: BookingStatus = free ? "CONFIRMED" : "PENDING_PAYMENT";
    const staffId = caller.channel === "STAFF" ? caller.principal.id : null;
    const order = await tx.ticketOrder.create({
      data: {
        reference: newBookingReference(),
        eventId: event.id,
        status,
        channel: caller.channel,
        buyerName: input.buyerName,
        buyerEmail: input.buyerEmail,
        buyerEmailNormalized: input.buyerEmailNormalized,
        buyerPhone: input.buyerPhone,
        createdByStaffId: staffId,
        idempotencyKeyHash: input.keyHash,
        requestHash: input.hash,
        ticketCount,
        subtotalMinor: subtotal,
        feeMinor: 0n,
        taxMinor: 0n,
        totalMinor: subtotal,
        currency: "INR",
        // Fees and GST are not decided (D11): base prices only, marked provisional.
        pricingProvisional: true,
        holdExpiresAt: free ? null : holdExpiresAt,
        confirmedAt: free ? now : null,
        items: {
          create: priced.map((line) => ({
            ticketTypeId: line.ticketTypeId,
            ticketTypeName: line.name,
            ticketKind: line.kind,
            unitPriceMinor: line.unitPrice,
            quantity: line.quantity,
            lineTotalMinor: line.lineTotal,
          })),
        },
        holds: {
          create: priced.map((line) => ({
            ticketTypeId: line.ticketTypeId,
            quantity: line.quantity,
            status: free ? "CONVERTED" : "ACTIVE",
            expiresAt: holdExpiresAt,
            closedAt: free ? now : null,
          })),
        },
      },
      include: WITH_LINES,
    });
    if (free) {
      const issued = await this.tickets.issueForOrder(tx, issueInputOf(order));
      await this.notifyConfirmed(tx, order, issued, false);
    }
    await this.history(
      tx,
      order.id,
      null,
      status,
      caller.channel === "STAFF" ? "STAFF" : "BUYER",
      staffId,
      null,
    );
    await this.audit.record(
      context,
      {
        action: free ? "booking.confirmed" : "booking.created",
        targetType: "ticket_order",
        targetId: order.id,
        permissionKey: caller.channel === "STAFF" ? "bookings.create" : null,
        after: snapshot(order),
      },
      tx,
    );
    return order;
  }

  /** Checks every requested line against the event's ticket types and prices it at base price (D25.4). */
  private price(event: BookableEvent, items: BookingInput["items"], caller: Caller, now: Date) {
    const fields: Record<string, string> = {};
    const lines: {
      ticketTypeId: string;
      name: string;
      kind: string;
      unitPrice: bigint;
      quantity: number;
      lineTotal: bigint;
    }[] = [];
    items.forEach((item, index) => {
      const type = event.ticketTypes.find((candidate) => candidate.id === item.ticketTypeId);
      const at = `items.${index}`;
      if (!type || !type.isActive) {
        fields[`${at}.ticketTypeId`] = "This ticket type is not on sale.";
        return;
      }
      if ((type.salesStartAt && type.salesStartAt > now) || (type.salesEndAt && type.salesEndAt <= now)) {
        fields[`${at}.ticketTypeId`] = `${type.name} is not on sale right now.`;
        return;
      }
      if (type.kind === "COMPLIMENTARY") {
        const allowed =
          caller.channel === "STAFF" &&
          this.authz.decide(caller.principal, "bookings.manage", { cityId: event.cityId, eventId: event.id })
            .allowed;
        if (!allowed) {
          fields[`${at}.ticketTypeId`] = "Complimentary tickets are issued by staff with bookings.manage.";
          return;
        }
      }
      if (item.quantity < type.minPerOrder || item.quantity > type.maxPerOrder) {
        fields[`${at}.quantity`] =
          `${type.name}: choose between ${type.minPerOrder} and ${type.maxPerOrder} tickets per booking.`;
        return;
      }
      if (type.currency !== "INR") {
        fields[`${at}.ticketTypeId`] = "Only INR ticket types can be booked.";
        return;
      }
      lines.push({
        ticketTypeId: type.id,
        name: type.name,
        kind: type.kind,
        unitPrice: type.priceMinor,
        quantity: item.quantity,
        lineTotal: type.priceMinor * BigInt(item.quantity),
      });
    });
    if (Object.keys(fields).length > 0) throw invalidFields(fields);
    return lines;
  }

  // ─── Expiry ───────────────────────────────────────────────────────────────────────────────────────

  /** Expires every overdue hold (the sweeper and the staff "expire now" action). Returns how many. */
  async expireDue(context: RequestContext, limit: number): Promise<number> {
    const due = await this.prisma.client.ticketOrder.findMany({
      where: { status: { in: [...AWAITING] }, holdExpiresAt: { lte: new Date() } },
      orderBy: [{ holdExpiresAt: "asc" }, { id: "asc" }],
      take: limit,
      select: { id: true },
    });
    let expired = 0;
    for (const { id } of due) if (await this.expire(context, id)) expired += 1;
    return expired;
  }

  private async expireOverdueFor(context: RequestContext, eventId: string, email: string, phone: string) {
    const due = await this.prisma.client.ticketOrder.findMany({
      where: {
        eventId,
        status: { in: [...AWAITING] },
        holdExpiresAt: { lte: new Date() },
        OR: [{ buyerEmailNormalized: email }, { buyerPhone: phone }],
      },
      select: { id: true },
    });
    for (const { id } of due) await this.expire(context, id);
  }

  /** A read of an order whose hold has run out expires it first, so nobody sees a stale hold. */
  private async fresh(order: OrderRow): Promise<OrderRow> {
    if (!isAwaiting(order.status) || !order.holdExpiresAt || order.holdExpiresAt > new Date()) return order;
    await this.expire(SYSTEM_CONTEXT("lazy-expiry"), order.id);
    return this.prisma.client.ticketOrder.findUniqueOrThrow({ where: { id: order.id }, include: WITH_LINES });
  }

  /** Expires one order if it is still awaiting payment and overdue. Returns true when it changed. */
  private async expire(context: RequestContext, orderId: string): Promise<boolean> {
    return this.prisma.client.$transaction(async (tx) => {
      const order = await this.lockOrder(tx, orderId);
      if (!order || !isAwaiting(order.status) || !order.holdExpiresAt || order.holdExpiresAt > new Date()) {
        return false;
      }
      const now = new Date();
      await this.closeHolds(tx, order, "EXPIRED", now);
      const updated = await tx.ticketOrder.update({
        where: { id: order.id },
        data: { status: "EXPIRED", expiredAt: now, version: { increment: 1 } },
      });
      await this.history(
        tx,
        order.id,
        order.status,
        "EXPIRED",
        "SYSTEM",
        null,
        "Hold expired before payment.",
      );
      await this.audit.record(
        context,
        {
          action: "booking.expired",
          targetType: "ticket_order",
          targetId: order.id,
          before: snapshot(order),
          after: snapshot(updated),
        },
        tx,
      );
      return true;
    });
  }

  // ─── Cancellation ─────────────────────────────────────────────────────────────────────────────────

  private async cancelIn(
    context: RequestContext,
    orderId: string,
    input: { actor: "BUYER" | "STAFF"; staffId?: string; reason: string; version?: number },
  ): Promise<OrderRow> {
    await this.prisma.client.$transaction(async (tx) => {
      const order = await this.lockOrder(tx, orderId);
      if (!order) throw new ApiException(ErrorCode.NOT_FOUND);
      if (input.version !== undefined && order.version !== input.version) throw staleVersion();
      const now = new Date();
      if (isAwaiting(order.status)) {
        await this.closeHolds(tx, order, "RELEASED", now);
      } else if (order.status === "CONFIRMED") {
        if (order.totalMinor > 0n) {
          throw conflict(
            "REFUND_REQUIRED",
            "This booking is paid. Cancelling it needs a refund, which is not available yet (D11).",
            "status",
          );
        }
        if (input.actor !== "STAFF") throw invalidTransition(order.status, "cancel");
        const { used } = await this.tickets.voidForOrder(tx, order.id, input.reason);
        if (used > 0) {
          throw conflict(
            "TICKETS_USED",
            `${used} ticket(s) of this booking were already checked in. Undo those check-ins first.`,
            "status",
          );
        }
        await this.inventory.unsell(tx, linesOf(order.items));
      } else {
        throw invalidTransition(order.status, "cancel");
      }
      const updated = await tx.ticketOrder.update({
        where: { id: order.id },
        data: {
          status: "CANCELLED",
          cancelledAt: now,
          confirmedAt: null,
          cancelReason: input.reason,
          version: { increment: 1 },
        },
      });
      await this.history(
        tx,
        order.id,
        order.status,
        "CANCELLED",
        input.actor,
        input.staffId ?? null,
        input.reason,
      );
      await this.audit.record(
        context,
        {
          action: "booking.cancelled",
          targetType: "ticket_order",
          targetId: order.id,
          permissionKey: input.actor === "STAFF" ? "bookings.manage" : null,
          before: snapshot(order),
          after: snapshot(updated),
          reason: input.reason,
        },
        tx,
      );
      const vars = await this.bookingVariables(tx, updated);
      await this.notifications.notify(
        {
          templateKey: "booking.cancelled",
          to: { EMAIL: updated.buyerEmail, SMS: updated.buyerPhone },
          variables: { ...vars, reason: input.reason },
          dedupeKey: `booking.cancelled:${updated.id}`,
          source: { type: "ticket_order", id: updated.id },
        },
        tx,
      );
    });
    return this.prisma.client.ticketOrder.findUniqueOrThrow({ where: { id: orderId }, include: WITH_LINES });
  }

  // ─── Payment outcomes (called by the payments module inside its transaction) ──────────────────────

  private async onCaptured(tx: PrismaTx, orderId: string): Promise<CaptureResult> {
    const order = await this.lockOrder(tx, orderId);
    if (!order) return "CLOSED_ORDER";
    const now = new Date();
    let result: CaptureResult;
    let status: BookingStatus;
    let reason: string;
    if (isAwaiting(order.status)) {
      // The hold may be overdue but not yet swept: its seats were never released, so they are still ours.
      await this.closeHolds(tx, order, "CONVERTED", now, true);
      result = "CONFIRMED";
      status = "CONFIRMED";
      reason = "Payment captured.";
    } else if (order.status === "EXPIRED") {
      const sold = await this.inventory.sellWithoutHold(tx, linesOf(order.items));
      result = sold ? "LATE_CONFIRMED" : "UNFULFILLABLE";
      status = sold ? "CONFIRMED" : "PAID_UNFULFILLABLE";
      reason = sold
        ? "Payment captured after the hold expired; seats were still free."
        : "Payment captured after the hold expired; the seats are gone. Refund needed.";
    } else {
      return "CLOSED_ORDER";
    }
    const updated = await tx.ticketOrder.update({
      where: { id: order.id },
      data: {
        status,
        confirmedAt: status === "CONFIRMED" ? now : null,
        expiredAt: null,
        version: { increment: 1 },
      },
    });
    if (status === "CONFIRMED") {
      const issued = await this.tickets.issueForOrder(tx, issueInputOf(updated, order.items));
      await this.notifyConfirmed(tx, updated, issued, true);
    }
    await this.history(tx, order.id, order.status, status, "GATEWAY", null, reason);
    await this.audit.record(
      GATEWAY_CONTEXT,
      {
        action: status === "CONFIRMED" ? "booking.confirmed" : "booking.unfulfillable",
        targetType: "ticket_order",
        targetId: order.id,
        before: snapshot(order),
        after: snapshot(updated),
        reason,
      },
      tx,
    );
    return result;
  }

  private async onFailed(tx: PrismaTx, orderId: string, reason: string): Promise<boolean> {
    const order = await this.lockOrder(tx, orderId);
    if (!order || order.status !== "PENDING_PAYMENT") return false;
    await tx.ticketOrder.update({
      where: { id: order.id },
      data: { status: "PAYMENT_FAILED", version: { increment: 1 } },
    });
    await this.history(tx, order.id, order.status, "PAYMENT_FAILED", "GATEWAY", null, reason.slice(0, 500));
    return true;
  }

  // ─── Notifications (D27): queued in the same transaction, so they exist only if it commits ─────────

  private async bookingVariables(
    tx: PrismaTx,
    order: Prisma.TicketOrderGetPayload<object>,
  ): Promise<Record<string, string>> {
    const event = (await this.inventory.summaries([order.eventId], tx)).get(order.eventId);
    return {
      buyerName: order.buyerName,
      reference: order.reference,
      eventTitle: event?.title ?? "your event",
      eventStart: event ? formatEventStart(event.startsAt, event.timezone) : "see your booking",
    };
  }

  private async notifyConfirmed(
    tx: PrismaTx,
    order: Prisma.TicketOrderGetPayload<object>,
    issued: readonly { id: string; number: string }[],
    paid: boolean,
  ): Promise<void> {
    const vars = await this.bookingVariables(tx, order);
    const to = { EMAIL: order.buyerEmail, SMS: order.buyerPhone };
    const source = { type: "ticket_order", id: order.id };
    await this.notifications.notify(
      {
        templateKey: "booking.confirmed",
        to,
        variables: { ...vars, ticketCount: String(order.ticketCount), total: formatRupees(order.totalMinor) },
        dedupeKey: `booking.confirmed:${order.id}`,
        source,
      },
      tx,
    );
    if (paid && order.totalMinor > 0n) {
      await this.notifications.notify(
        {
          templateKey: "payment.captured",
          to,
          variables: { ...vars, amount: formatRupees(order.totalMinor) },
          dedupeKey: `payment.captured:${order.id}`,
          source,
        },
        tx,
      );
    }
    if (issued.length > 0) {
      await this.notifications.notify(
        {
          templateKey: "ticket.delivered",
          to,
          variables: {
            ...vars,
            ticketCount: String(issued.length),
            ticketNumbers: issued.map((ticket) => ticket.number).join("\n"),
          },
          dedupeKey: `ticket.delivered:${order.id}`,
          source,
          attachments: issued.map((ticket) => ({ kind: "ticket-qr", ref: ticket.id })),
        },
        tx,
      );
    }
  }

  /**
   * One reminder about 24 hours before an event starts (D27). The template is locked until the founder
   * approves reminders, so this returns at once; the dedupe key keeps it to one per booking.
   */
  async remindDue(now: Date, limit: number): Promise<number> {
    const channels = ["EMAIL", "SMS"] as const;
    const active = await Promise.all(channels.map((c) => this.notifications.isActive("event.reminder", c)));
    if (!active.some(Boolean)) return 0;
    const eventIds = await this.inventory.idsWhere({
      status: "PUBLISHED",
      startsAt: { gt: now, lte: new Date(now.getTime() + 24 * 3600 * 1000) },
    });
    if (eventIds.length === 0) return 0;
    const orders = await this.prisma.client.ticketOrder.findMany({
      where: { eventId: { in: eventIds }, status: "CONFIRMED" },
      orderBy: { id: "asc" },
      take: limit,
    });
    let queued = 0;
    for (const order of orders) {
      const ids = await this.prisma.client.$transaction(async (tx) => {
        const vars = await this.bookingVariables(tx, order);
        return this.notifications.notify(
          {
            templateKey: "event.reminder",
            to: { EMAIL: order.buyerEmail, SMS: order.buyerPhone },
            variables: { ...vars, ticketCount: String(order.ticketCount) },
            dedupeKey: `event.reminder:${order.id}`,
            source: { type: "ticket_order", id: order.id },
          },
          tx,
        );
      });
      queued += ids.length;
    }
    return queued;
  }

  // ─── Helpers ──────────────────────────────────────────────────────────────────────────────────────

  private async lockOrder(tx: PrismaTx, orderId: string): Promise<OrderRow | null> {
    await tx.$queryRaw`SELECT id FROM ticket_orders WHERE id = ${orderId}::uuid FOR UPDATE`;
    return tx.ticketOrder.findUnique({ where: { id: orderId }, include: WITH_LINES });
  }

  /** Closes the order's active holds and moves their seats: released, expired or converted to sold. */
  private async closeHolds(
    tx: PrismaTx,
    order: OrderRow,
    status: "RELEASED" | "EXPIRED" | "CONVERTED",
    now: Date,
    convert = false,
  ): Promise<void> {
    const active = order.holds.filter((hold) => hold.status === "ACTIVE");
    if (active.length === 0) return;
    if (convert) await this.inventory.convert(tx, linesOf(active));
    else await this.inventory.release(tx, linesOf(active));
    await tx.inventoryHold.updateMany({
      where: { id: { in: active.map((hold) => hold.id) }, status: "ACTIVE" },
      data: { status, closedAt: now },
    });
  }

  private async history(
    tx: PrismaTx,
    orderId: string,
    fromStatus: string | null,
    toStatus: BookingStatus,
    actorType: HistoryActor,
    actorStaffId: string | null,
    reason: string | null,
  ): Promise<void> {
    await tx.ticketOrderStatusHistory.create({
      data: { orderId, fromStatus, toStatus, actorType, actorStaffId, reason },
    });
  }
}

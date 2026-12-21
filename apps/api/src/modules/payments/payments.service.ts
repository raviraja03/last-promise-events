import { Inject, Injectable, Logger } from "@nestjs/common";

import type { RequestContext } from "../../common/auth/index.js";
import { ApiException, ErrorCode, isUniqueViolation } from "../../common/http/index.js";
import { APP_CONFIG, type AppConfig } from "../../config/index.js";
import { type Prisma, PrismaService, type PrismaTx } from "../../infrastructure/prisma/index.js";
import { AuditService } from "../audit/index.js";
import { NotificationsService } from "../notifications/index.js";
import { type CaptureResult, PaymentOutcomes } from "./payment-outcomes.js";
import {
  type CheckoutDetails,
  type GatewayEvent,
  PAYMENT_PROVIDER,
  type PaymentProvider,
} from "./payment-provider.js";

export type IssueKind =
  "AMOUNT_MISMATCH" | "UNFULFILLABLE_CAPTURE" | "CAPTURE_ON_CLOSED_ORDER" | "UNKNOWN_PROVIDER_ORDER";

export type EventSource = "WEBHOOK" | "RECONCILIATION";
type Outcome = "APPLIED" | "IGNORED" | "ISSUE";

export interface ApplyResult {
  readonly duplicate: boolean;
  readonly outcome: Outcome | "DUPLICATE";
  readonly note: string | null;
}

/** Only identifiers, amounts and status are kept from a gateway event (no card, account or contact data). */
function redactedPayload(event: GatewayEvent): Prisma.InputJsonValue {
  return {
    type: event.type,
    providerOrderId: event.providerOrderId,
    providerPaymentId: event.providerPaymentId,
    amountMinor: event.amountMinor,
    currency: event.currency,
    method: event.method,
    errorCode: event.errorCode,
    errorDescription: event.errorDescription,
  };
}

const CAPTURE_ISSUES: Partial<Record<CaptureResult, { kind: IssueKind; detail: string }>> = {
  UNFULFILLABLE: {
    kind: "UNFULFILLABLE_CAPTURE",
    detail:
      "Payment captured after the hold expired and the seats were sold to someone else. The buyer must be refunded (refunds wait for D11).",
  },
  CLOSED_ORDER: {
    kind: "CAPTURE_ON_CLOSED_ORDER",
    detail:
      "Payment captured for a booking that was already cancelled or settled. The buyer must be refunded.",
  },
};

export function paymentView(row: Prisma.PaymentGetPayload<object>) {
  return {
    id: row.id,
    orderId: row.orderId,
    orderReference: row.orderReference,
    provider: row.provider,
    providerOrderId: row.providerOrderId,
    providerPaymentId: row.providerPaymentId,
    amountMinor: Number(row.amountMinor),
    currency: row.currency,
    status: row.status,
    capturedAt: row.capturedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function attemptView(row: Prisma.PaymentAttemptGetPayload<object>) {
  return {
    id: row.id,
    providerPaymentId: row.providerPaymentId,
    status: row.status,
    amountMinor: Number(row.amountMinor),
    currency: row.currency,
    method: row.method,
    errorCode: row.errorCode,
    errorDescription: row.errorDescription,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/**
 * Gateway payments (ADR-008, D25). The gateway's signed webhook is the only thing that marks a payment
 * captured: nothing a browser or app sends can. Each verified event is stored once (UNIQUE provider +
 * event ID) and applied in one transaction with the order change, so a duplicate or replayed webhook
 * changes nothing. Differences that need a person become reconciliation issues.
 */
@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);
  private readonly prisma: PrismaService;
  private readonly provider: PaymentProvider;
  private readonly outcomes: PaymentOutcomes;
  private readonly audit: AuditService;
  private readonly notifications: NotificationsService;
  private readonly adminWebBaseUrl: string;

  constructor(
    prisma: PrismaService,
    @Inject(PAYMENT_PROVIDER) provider: PaymentProvider,
    outcomes: PaymentOutcomes,
    audit: AuditService,
    notifications: NotificationsService,
    @Inject(APP_CONFIG) config: AppConfig,
  ) {
    this.prisma = prisma;
    this.provider = provider;
    this.outcomes = outcomes;
    this.audit = audit;
    this.notifications = notifications;
    this.adminWebBaseUrl = config.adminWebBaseUrl;
  }

  get providerName(): string {
    return this.provider.name;
  }

  // ─── Checkout ─────────────────────────────────────────────────────────────────────────────────────

  /**
   * The gateway order for a ticket order, created on first use. The gateway is called outside any
   * database transaction (ADR-008); if two requests race, the second keeps the first one's order.
   */
  async ensureCheckout(
    context: RequestContext,
    order: { id: string; reference: string; amountMinor: number; currency: "INR" },
  ): Promise<CheckoutDetails> {
    const existing = await this.prisma.client.payment.findUnique({ where: { orderId: order.id } });
    if (existing) return this.checkoutOf(existing);
    const created = await this.provider.createOrder({
      amountMinor: order.amountMinor,
      currency: order.currency,
      receipt: order.reference,
      notes: { bookingReference: order.reference },
    });
    try {
      const row = await this.prisma.client.$transaction(async (tx) => {
        const payment = await tx.payment.create({
          data: {
            orderId: order.id,
            orderReference: order.reference,
            provider: this.provider.name,
            providerOrderId: created.providerOrderId,
            amountMinor: BigInt(order.amountMinor),
            currency: order.currency,
            status: "CREATED",
          },
        });
        await this.audit.record(
          context,
          {
            action: "payment.checkout_created",
            targetType: "payment",
            targetId: payment.id,
            after: paymentView(payment),
          },
          tx,
        );
        return payment;
      });
      return this.checkoutOf(row);
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      const winner = await this.prisma.client.payment.findUniqueOrThrow({ where: { orderId: order.id } });
      return this.checkoutOf(winner);
    }
  }

  private checkoutOf(row: {
    providerOrderId: string;
    amountMinor: bigint;
    currency: string;
  }): CheckoutDetails {
    return this.provider.checkoutDetails({
      providerOrderId: row.providerOrderId,
      amountMinor: Number(row.amountMinor),
      currency: row.currency,
    });
  }

  /** Payments and attempts for one order (the booking page). */
  async forOrder(orderId: string) {
    const rows = await this.prisma.client.payment.findMany({
      where: { orderId },
      include: { attempts: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] } },
    });
    return rows.map((row) => ({ ...paymentView(row), attempts: row.attempts.map(attemptView) }));
  }

  // ─── Webhooks ─────────────────────────────────────────────────────────────────────────────────────

  /**
   * Verifies and applies one webhook. An unverifiable request is refused (400) and nothing is stored.
   * A verified event of a type this system ignores is acknowledged (200) so the gateway stops retrying.
   */
  async handleWebhook(
    context: RequestContext,
    rawBody: Buffer | undefined,
    signature: string | undefined,
  ): Promise<ApplyResult> {
    if (!rawBody || rawBody.length === 0 || !this.provider.verifyWebhook(rawBody, signature)) {
      this.logger.warn("Refused a gateway webhook with a missing or invalid signature.");
      throw new ApiException(ErrorCode.BAD_REQUEST, { message: "The webhook signature is not valid." });
    }
    const event = this.provider.parseWebhook(rawBody);
    if (!event) return { duplicate: false, outcome: "IGNORED", note: "Event type not handled." };
    return this.apply(context, event, "WEBHOOK");
  }

  /**
   * Applies a verified gateway event exactly once. On an unexpected failure the event is recorded as
   * FAILED and the error is rethrown (5xx), so the gateway retries and the retry is processed again.
   */
  async apply(context: RequestContext, event: GatewayEvent, source: EventSource): Promise<ApplyResult> {
    try {
      return await this.prisma.client.$transaction((tx) => this.applyIn(tx, context, event, source));
    } catch (error) {
      if (isUniqueViolation(error)) {
        // Another delivery of the same event committed first.
        return { duplicate: true, outcome: "DUPLICATE", note: null };
      }
      await this.recordFailure(event, source, error);
      throw error;
    }
  }

  private async applyIn(
    tx: PrismaTx,
    context: RequestContext,
    event: GatewayEvent,
    source: EventSource,
  ): Promise<ApplyResult> {
    const key = { provider: this.provider.name, providerEventId: event.id };
    const seen = await tx.paymentEvent.findUnique({
      where: { provider_providerEventId: key },
    });
    if (seen && seen.outcome !== "FAILED") return { duplicate: true, outcome: "DUPLICATE", note: null };

    const { outcome, note } = await this.applyEvent(tx, context, event);
    const data = {
      eventType: event.type,
      source,
      providerOrderId: event.providerOrderId,
      payload: redactedPayload(event),
      outcome,
      note,
      processedAt: new Date(),
    };
    if (seen) {
      await tx.paymentEvent.update({ where: { id: seen.id }, data: { ...data, attempts: { increment: 1 } } });
    } else {
      await tx.paymentEvent.create({ data: { ...key, ...data } });
    }
    return { duplicate: false, outcome, note };
  }

  private async recordFailure(event: GatewayEvent, source: EventSource, error: unknown): Promise<void> {
    const note = `Processing failed: ${error instanceof Error ? error.name : "error"}. The gateway will retry.`;
    try {
      await this.prisma.client.paymentEvent.upsert({
        where: { provider_providerEventId: { provider: this.provider.name, providerEventId: event.id } },
        create: {
          provider: this.provider.name,
          providerEventId: event.id,
          eventType: event.type,
          source,
          providerOrderId: event.providerOrderId,
          payload: redactedPayload(event),
          outcome: "FAILED",
          note,
        },
        update: { outcome: "FAILED", note, attempts: { increment: 1 } },
      });
    } catch (recordError) {
      this.logger.error(`Could not record a failed gateway event: ${String(recordError)}`);
    }
  }

  private async applyEvent(
    tx: PrismaTx,
    context: RequestContext,
    event: GatewayEvent,
  ): Promise<{ outcome: Outcome; note: string | null }> {
    // Serialises every event for one gateway order (and, through the order lock the handler takes,
    // every expiry or cancellation of the booking).
    await tx.$queryRaw`SELECT id FROM payments WHERE provider_order_id = ${event.providerOrderId} FOR UPDATE`;
    const payment = await tx.payment.findUnique({ where: { providerOrderId: event.providerOrderId } });
    if (!payment) {
      await this.openIssue(tx, context, {
        kind: "UNKNOWN_PROVIDER_ORDER",
        dedupeKey: `${event.providerOrderId}:${event.providerPaymentId}`,
        providerOrderId: event.providerOrderId,
        providerPaymentId: event.providerPaymentId,
        amountMinor: event.amountMinor,
        detail: `The gateway reported ${event.type} for an order this system did not create.`,
      });
      return { outcome: "ISSUE", note: "Unknown gateway order." };
    }

    const attempt = await tx.paymentAttempt.findUnique({
      where: { providerPaymentId: event.providerPaymentId },
    });
    if (attempt && attempt.paymentId !== payment.id) {
      return { outcome: "IGNORED", note: "The payment ID belongs to another gateway order." };
    }
    const status =
      event.type === "payment.captured"
        ? "CAPTURED"
        : event.type === "payment.failed"
          ? "FAILED"
          : "AUTHORIZED";
    // A settled attempt never moves back (a late "authorized" or "failed" after "captured").
    if (attempt?.status === "CAPTURED" || (attempt?.status === "FAILED" && status !== "CAPTURED")) {
      return { outcome: "IGNORED", note: `The attempt is already ${attempt.status.toLowerCase()}.` };
    }
    const attemptData = {
      status,
      amountMinor: BigInt(event.amountMinor),
      currency: event.currency,
      method: event.method,
      errorCode: event.errorCode,
      errorDescription: event.errorDescription,
    };
    if (attempt) await tx.paymentAttempt.update({ where: { id: attempt.id }, data: attemptData });
    else
      await tx.paymentAttempt.create({
        data: { ...attemptData, paymentId: payment.id, providerPaymentId: event.providerPaymentId },
      });

    if (status === "AUTHORIZED")
      return { outcome: "APPLIED", note: "Authorised; capture follows (auto-capture)." };

    if (status === "FAILED") {
      const changed = await this.outcomes.get().onFailed(tx, {
        orderId: payment.orderId,
        reason: (event.errorDescription ?? event.errorCode ?? "Payment failed").slice(0, 500),
      });
      await this.audit.record(
        context,
        {
          action: "payment.failed",
          targetType: "payment",
          targetId: payment.id,
          after: { providerPaymentId: event.providerPaymentId, errorCode: event.errorCode },
        },
        tx,
      );
      return {
        outcome: changed ? "APPLIED" : "IGNORED",
        note: changed ? null : "The booking was not awaiting payment.",
      };
    }

    // Captured: the amount must match what this system asked for, in the same currency.
    if (BigInt(event.amountMinor) !== payment.amountMinor || event.currency !== payment.currency) {
      await this.openIssue(tx, context, {
        kind: "AMOUNT_MISMATCH",
        dedupeKey: event.providerPaymentId,
        paymentId: payment.id,
        orderReference: payment.orderReference,
        providerOrderId: payment.providerOrderId,
        providerPaymentId: event.providerPaymentId,
        amountMinor: event.amountMinor,
        detail: `Captured ${event.amountMinor} ${event.currency}; the booking asked for ${payment.amountMinor} ${payment.currency}. The booking was not confirmed.`,
      });
      return { outcome: "ISSUE", note: "Amount or currency mismatch." };
    }
    if (payment.status === "CAPTURED") {
      // A second successful payment for the same gateway order: the buyer paid twice.
      await this.openIssue(tx, context, {
        kind: "CAPTURE_ON_CLOSED_ORDER",
        dedupeKey: event.providerPaymentId,
        paymentId: payment.id,
        orderReference: payment.orderReference,
        providerOrderId: payment.providerOrderId,
        providerPaymentId: event.providerPaymentId,
        amountMinor: event.amountMinor,
        detail:
          "A second payment was captured for a booking that was already paid. The buyer must be refunded.",
      });
      return { outcome: "ISSUE", note: "Second capture for the same booking." };
    }

    const now = new Date();
    await tx.payment.update({
      where: { id: payment.id },
      data: { status: "CAPTURED", capturedAt: now, providerPaymentId: event.providerPaymentId },
    });
    const result = await this.outcomes.get().onCaptured(tx, {
      orderId: payment.orderId,
      amountMinor: event.amountMinor,
      currency: event.currency,
    });
    await this.audit.record(
      context,
      {
        action: "payment.captured",
        targetType: "payment",
        targetId: payment.id,
        after: { providerPaymentId: event.providerPaymentId, amountMinor: event.amountMinor, result },
      },
      tx,
    );
    const issue = CAPTURE_ISSUES[result];
    if (issue) {
      await this.openIssue(tx, context, {
        kind: issue.kind,
        dedupeKey: event.providerPaymentId,
        paymentId: payment.id,
        orderReference: payment.orderReference,
        providerOrderId: payment.providerOrderId,
        providerPaymentId: event.providerPaymentId,
        amountMinor: event.amountMinor,
        detail: issue.detail,
      });
      return { outcome: "ISSUE", note: issue.detail };
    }
    return {
      outcome: "APPLIED",
      note: result === "LATE_CONFIRMED" ? "Confirmed after the hold expired." : null,
    };
  }

  /** Opens an issue once per kind and subject; detecting it again changes nothing. */
  async openIssue(
    tx: PrismaTx,
    context: RequestContext,
    input: {
      kind: IssueKind;
      dedupeKey: string;
      paymentId?: string;
      orderReference?: string;
      providerOrderId?: string;
      providerPaymentId?: string;
      amountMinor?: number;
      detail: string;
    },
  ): Promise<void> {
    const existing = await tx.reconciliationIssue.findUnique({
      where: { kind_dedupeKey: { kind: input.kind, dedupeKey: input.dedupeKey.slice(0, 140) } },
    });
    if (existing) return;
    const row = await tx.reconciliationIssue.create({
      data: {
        kind: input.kind,
        dedupeKey: input.dedupeKey.slice(0, 140),
        status: "OPEN",
        provider: this.provider.name,
        paymentId: input.paymentId ?? null,
        orderReference: input.orderReference ?? null,
        providerOrderId: input.providerOrderId ?? null,
        providerPaymentId: input.providerPaymentId ?? null,
        amountMinor: input.amountMinor === undefined ? null : BigInt(input.amountMinor),
        detail: input.detail.slice(0, 1000),
      },
    });
    await this.audit.record(
      context,
      {
        action: "reconciliation.issue_opened",
        targetType: "reconciliation_issue",
        targetId: row.id,
        after: {
          kind: row.kind,
          orderReference: row.orderReference,
          providerPaymentId: row.providerPaymentId,
        },
      },
      tx,
    );
    // Operational alert (D27): to NOTIFICATION_OPS_EMAIL when set. No amounts or buyer details.
    const ops = this.notifications.opsEmail;
    if (ops) {
      await this.notifications.notify(
        {
          templateKey: "ops.reconciliation_issue",
          to: { EMAIL: ops },
          variables: {
            kind: row.kind,
            reference: row.orderReference ?? "",
            link: `${this.adminWebBaseUrl}/payments/reconciliation`,
          },
          dedupeKey: `ops.reconciliation_issue:${row.id}`,
          source: { type: "reconciliation_issue", id: row.id },
        },
        tx,
      );
    }
  }
}

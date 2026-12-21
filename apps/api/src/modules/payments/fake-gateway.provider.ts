import { createHmac, randomBytes } from "node:crypto";

import { Inject, Injectable, Logger, type OnModuleInit } from "@nestjs/common";
import { z } from "zod";

import { APP_CONFIG, type AppConfig } from "../../config/index.js";
import { constantTimeEqual } from "../../infrastructure/security/index.js";
import type {
  CheckoutDetails,
  GatewayEvent,
  GatewayEventType,
  GatewayPayment,
  PaymentProvider,
} from "./payment-provider.js";

export const FAKE_SIGNATURE_HEADER = "x-fake-gateway-signature";

const HANDLED: readonly GatewayEventType[] = ["payment.authorized", "payment.captured", "payment.failed"];

/** The fake gateway's webhook body. It mirrors the shape of real gateway events (an id, a type, a payment). */
const webhookSchema = z.object({
  id: z.string().min(1).max(100),
  event: z.string().min(1).max(40),
  payload: z.object({
    payment: z.object({
      id: z.string().min(1).max(64),
      order_id: z.string().min(1).max(64),
      amount: z.number().int().min(0),
      currency: z.string().length(3),
      status: z.string().max(20),
      method: z.string().max(24).nullable().optional(),
      error_code: z.string().max(64).nullable().optional(),
      error_description: z.string().max(500).nullable().optional(),
    }),
  }),
});

interface FakeOrder {
  amountMinor: number;
  currency: string;
  payments: GatewayPayment[];
}

/**
 * DEVELOPMENT AND TEST ONLY (ADR-008): a gateway that keeps its orders in memory and signs its webhooks
 * with HMAC-SHA256 (PAYMENT_FAKE_WEBHOOK_SECRET). It never moves money. Production refuses to start
 * with it (config). Its "hosted checkout" is the development simulator (`/api/v1/dev/fake-gateway`),
 * which plays the buyer and then sends the signed webhook exactly as a gateway would.
 */
@Injectable()
export class FakePaymentProvider implements PaymentProvider, OnModuleInit {
  readonly name = "fake" as const;
  private readonly logger = new Logger(FakePaymentProvider.name);
  private readonly secret: string;
  private readonly ephemeral: boolean;
  private readonly orders = new Map<string, FakeOrder>();

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.secret = config.payments.fakeWebhookSecret;
    this.ephemeral = config.payments.ephemeralSecrets.length > 0;
  }

  onModuleInit(): void {
    this.logger.warn("Payments use the FAKE gateway (test mode, D25): no real money can be taken.");
    if (this.ephemeral) {
      this.logger.warn(
        "Generated a per-process PAYMENT_FAKE_WEBHOOK_SECRET: signed test webhooks will not verify after a restart. Set it in .env (see .env.example).",
      );
    }
  }

  async createOrder(input: { amountMinor: number; currency: "INR" }): Promise<{ providerOrderId: string }> {
    const providerOrderId = `fake_order_${randomBytes(9).toString("base64url")}`;
    this.orders.set(providerOrderId, {
      amountMinor: input.amountMinor,
      currency: input.currency,
      payments: [],
    });
    return { providerOrderId };
  }

  sign(rawBody: Buffer | string): string {
    return createHmac("sha256", this.secret).update(rawBody).digest("hex");
  }

  verifyWebhook(rawBody: Buffer, signature: string | undefined): boolean {
    return typeof signature === "string" && constantTimeEqual(this.sign(rawBody), signature);
  }

  parseWebhook(rawBody: Buffer): GatewayEvent | null {
    let json: unknown;
    try {
      json = JSON.parse(rawBody.toString("utf8"));
    } catch {
      return null;
    }
    const parsed = webhookSchema.safeParse(json);
    if (!parsed.success || !HANDLED.includes(parsed.data.event as GatewayEventType)) return null;
    const payment = parsed.data.payload.payment;
    return {
      id: parsed.data.id,
      type: parsed.data.event as GatewayEventType,
      providerOrderId: payment.order_id,
      providerPaymentId: payment.id,
      amountMinor: payment.amount,
      currency: payment.currency,
      method: payment.method ?? null,
      errorCode: payment.error_code ?? null,
      errorDescription: payment.error_description ?? null,
    };
  }

  async fetchOrderPayments(providerOrderId: string): Promise<GatewayPayment[] | null> {
    const order = this.orders.get(providerOrderId);
    return order ? order.payments.map((payment) => ({ ...payment })) : null;
  }

  checkoutDetails(input: {
    providerOrderId: string;
    amountMinor: number;
    currency: string;
  }): CheckoutDetails {
    return {
      provider: this.name,
      ...input,
      simulator: `/api/v1/dev/fake-gateway/orders/${input.providerOrderId}/pay`,
    };
  }

  // ─── The simulator side: what the buyer and the gateway would do ───────────────────────────────────

  /**
   * Plays one payment attempt against a fake order and returns the signed webhook the gateway sends.
   * `deliver: false` records the payment without producing a webhook (a lost webhook, for
   * reconciliation tests and demos).
   */
  simulatePayment(
    providerOrderId: string,
    input: { outcome: "captured" | "failed"; amountMinor?: number; method?: string },
  ): { body: string; signature: string; providerPaymentId: string } | null {
    const order = this.orders.get(providerOrderId);
    if (!order) return null;
    const payment: GatewayPayment = {
      providerPaymentId: `fake_pay_${randomBytes(9).toString("base64url")}`,
      status: input.outcome,
      amountMinor: input.amountMinor ?? order.amountMinor,
      currency: order.currency,
      method: input.method ?? "upi",
      errorCode: input.outcome === "failed" ? "BAD_REQUEST_ERROR" : null,
      errorDescription:
        input.outcome === "failed" ? "Payment declined by the fake gateway (simulated)." : null,
    };
    order.payments.push(payment);
    const body = JSON.stringify({
      id: `fake_evt_${randomBytes(9).toString("base64url")}`,
      event: `payment.${input.outcome}`,
      payload: {
        payment: {
          id: payment.providerPaymentId,
          order_id: providerOrderId,
          amount: payment.amountMinor,
          currency: payment.currency,
          status: payment.status,
          method: payment.method,
          error_code: payment.errorCode,
          error_description: payment.errorDescription,
        },
      },
    });
    return { body, signature: this.sign(body), providerPaymentId: payment.providerPaymentId };
  }
}

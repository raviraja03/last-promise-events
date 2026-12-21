/**
 * The gateway port (ADR-008, D25). The domain never imports a gateway SDK: Razorpay plugs in behind this
 * interface once the gateway is approved (D6). Only the fake gateway exists today.
 */

export const PAYMENT_PROVIDER = Symbol("PAYMENT_PROVIDER");

export type GatewayEventType = "payment.authorized" | "payment.captured" | "payment.failed";

/** A verified, parsed gateway event: identifiers, amount and status only. */
export interface GatewayEvent {
  readonly id: string;
  readonly type: GatewayEventType;
  readonly providerOrderId: string;
  readonly providerPaymentId: string;
  readonly amountMinor: number;
  readonly currency: string;
  /** The method family (card, upi, netbanking, wallet); never card or account details. */
  readonly method: string | null;
  readonly errorCode: string | null;
  readonly errorDescription: string | null;
}

/** A payment as the gateway reports it when asked (reconciliation). */
export interface GatewayPayment {
  readonly providerPaymentId: string;
  readonly status: "authorized" | "captured" | "failed";
  readonly amountMinor: number;
  readonly currency: string;
  readonly method: string | null;
  readonly errorCode: string | null;
  readonly errorDescription: string | null;
}

/** What a client needs to open the gateway's hosted checkout for one gateway order. */
export interface CheckoutDetails {
  readonly provider: string;
  readonly providerOrderId: string;
  readonly amountMinor: number;
  readonly currency: string;
  /** For the fake gateway: the development-only simulator that stands in for the hosted page. */
  readonly simulator: string | null;
}

export interface PaymentProvider {
  readonly name: "fake";
  createOrder(input: {
    amountMinor: number;
    currency: "INR";
    receipt: string;
    notes: Readonly<Record<string, string>>;
  }): Promise<{ providerOrderId: string }>;
  /** Checks the webhook signature over the exact raw bytes received. */
  verifyWebhook(rawBody: Buffer, signature: string | undefined): boolean;
  /** Parses a verified webhook body; null for event types this system does not handle. */
  parseWebhook(rawBody: Buffer): GatewayEvent | null;
  /** The gateway's view of a gateway order's payments; null when the gateway does not know the order. */
  fetchOrderPayments(providerOrderId: string): Promise<GatewayPayment[] | null>;
  checkoutDetails(input: { providerOrderId: string; amountMinor: number; currency: string }): CheckoutDetails;
}

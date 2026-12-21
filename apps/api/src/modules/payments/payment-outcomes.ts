import { Injectable } from "@nestjs/common";

import type { PrismaTx } from "../../infrastructure/prisma/index.js";

/** What the owner of a paid order did with a captured payment. */
export type CaptureResult =
  /** The order was awaiting payment and is now confirmed. */
  | "CONFIRMED"
  /** The hold had expired, but seats were still free: confirmed anyway. */
  | "LATE_CONFIRMED"
  /** The hold had expired and the seats are gone: money taken, nothing to give (refund needed). */
  | "UNFULFILLABLE"
  /** The order was cancelled or already settled: money taken for a closed order (refund needed). */
  | "CLOSED_ORDER";

export interface PaymentOutcomeHandler {
  onCaptured(
    tx: PrismaTx,
    input: { orderId: string; amountMinor: number; currency: string },
  ): Promise<CaptureResult>;
  /** Returns true when the order changed (it was awaiting payment). */
  onFailed(tx: PrismaTx, input: { orderId: string; reason: string }): Promise<boolean>;
}

/**
 * Dependency inversion between payments and bookings (ADR-004, D25.8): bookings register what happens to
 * an order when its payment is captured or fails, and the payments module calls it inside the same
 * transaction that records the gateway event. Payments never imports the bookings module.
 */
@Injectable()
export class PaymentOutcomes {
  private handler: PaymentOutcomeHandler | null = null;

  register(handler: PaymentOutcomeHandler): void {
    if (this.handler) throw new Error("A payment outcome handler is already registered.");
    this.handler = handler;
  }

  get(): PaymentOutcomeHandler {
    if (!this.handler) throw new Error("No payment outcome handler is registered.");
    return this.handler;
  }
}

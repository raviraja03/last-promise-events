/** Shapes of the Phase 7 (D25) bookings and payments API responses, and their display helpers. */

import type { BookingTicket } from "./ticket-types";

type BadgeTone = "neutral" | "accent" | "warning" | "danger" | "success";

export const BOOKING_STATUSES = [
  "PENDING_PAYMENT",
  "PAYMENT_FAILED",
  "CONFIRMED",
  "EXPIRED",
  "CANCELLED",
  "PAID_UNFULFILLABLE",
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];
export const BOOKING_CHANNELS = ["WEB", "STAFF"] as const;
export const AWAITING: readonly string[] = ["PENDING_PAYMENT", "PAYMENT_FAILED"];
export const MAX_TICKETS_PER_BOOKING = 20;

export const PAYMENT_STATUSES = ["CREATED", "CAPTURED"] as const;
export const EVENT_OUTCOMES = ["APPLIED", "IGNORED", "ISSUE", "FAILED"] as const;
export const ISSUE_STATUSES = ["OPEN", "RESOLVED"] as const;
export const ISSUE_KINDS = [
  "AMOUNT_MISMATCH",
  "UNFULFILLABLE_CAPTURE",
  "CAPTURE_ON_CLOSED_ORDER",
  "UNKNOWN_PROVIDER_ORDER",
] as const;

export type BookingEvent = {
  id: string;
  title: string;
  slug: string;
  startsAt: string;
  endsAt: string;
  timezone: string;
  cityId: string;
} | null;

export type BookingSummary = {
  id: string;
  reference: string;
  eventId: string;
  event: BookingEvent;
  status: BookingStatus;
  channel: "WEB" | "STAFF";
  buyerName: string;
  buyerEmail: string;
  buyerPhone: string;
  ticketCount: number;
  subtotalMinor: number;
  feeMinor: number;
  taxMinor: number;
  totalMinor: number;
  currency: string;
  pricingProvisional: boolean;
  holdExpiresAt: string | null;
  confirmedAt: string | null;
  cancelledAt: string | null;
  expiredAt: string | null;
  cancelReason: string | null;
  createdByStaffId: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
};

export type PaymentAttempt = {
  id: string;
  providerPaymentId: string;
  status: "AUTHORIZED" | "CAPTURED" | "FAILED";
  amountMinor: number;
  currency: string;
  method: string | null;
  errorCode: string | null;
  errorDescription: string | null;
  createdAt: string;
  updatedAt: string;
};

export type Payment = {
  id: string;
  orderId: string;
  orderReference: string;
  provider: string;
  providerOrderId: string;
  providerPaymentId: string | null;
  amountMinor: number;
  currency: string;
  status: "CREATED" | "CAPTURED";
  capturedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type BookingDetail = BookingSummary & {
  createdByName: string | null;
  items: {
    ticketTypeId: string;
    ticketTypeName: string;
    ticketKind: string;
    unitPriceMinor: number;
    quantity: number;
    lineTotalMinor: number;
  }[];
  holds: {
    ticketTypeId: string;
    quantity: number;
    status: string;
    expiresAt: string;
    closedAt: string | null;
  }[];
  history: {
    fromStatus: string | null;
    toStatus: string;
    actorType: string;
    actorStaffId: string | null;
    actorName: string | null;
    reason: string | null;
    createdAt: string;
  }[];
  /** null without payments.read (payment data is finance data). */
  payments: (Payment & { attempts: PaymentAttempt[] })[] | null;
  /** Issued tickets (Phase 8, D26); null without tickets.read for the event. */
  tickets: BookingTicket[] | null;
};

export type BookableEvent = NonNullable<BookingEvent> & {
  ticketTypes: {
    id: string;
    name: string;
    kind: string;
    priceMinor: number;
    currency: string;
    available: number;
    minPerOrder: number;
    maxPerOrder: number;
    salesStartAt: string | null;
    salesEndAt: string | null;
  }[];
};

export type PaymentSummary = Payment & { attemptCount: number };

export type PaymentEvent = {
  id: string;
  provider: string;
  providerEventId: string;
  eventType: string;
  source: "WEBHOOK" | "RECONCILIATION";
  providerOrderId: string | null;
  payload: Record<string, unknown>;
  outcome: (typeof EVENT_OUTCOMES)[number];
  note: string | null;
  attempts: number;
  receivedAt: string;
  processedAt: string | null;
};

export type ReconciliationIssue = {
  id: string;
  kind: (typeof ISSUE_KINDS)[number];
  status: (typeof ISSUE_STATUSES)[number];
  provider: string;
  paymentId: string | null;
  orderReference: string | null;
  providerOrderId: string | null;
  providerPaymentId: string | null;
  amountMinor: number | null;
  detail: string;
  detectedAt: string;
  resolvedAt: string | null;
  resolvedBy: { id: string; fullName: string | null } | null;
  resolution: string | null;
  version: number;
};

export type PaymentDetail = Payment & {
  attempts: PaymentAttempt[];
  events: PaymentEvent[];
  issues: ReconciliationIssue[];
};

export type ReconciliationRun = {
  checked: number;
  applied: number;
  issues: number;
  unreachable: number;
  provider: string;
};

export function bookingTone(status: string): BadgeTone {
  switch (status) {
    case "CONFIRMED":
    case "CAPTURED":
    case "APPLIED":
    case "RESOLVED":
      return "success";
    case "PENDING_PAYMENT":
    case "CREATED":
    case "OPEN":
    case "ISSUE":
      return "warning";
    case "PAYMENT_FAILED":
    case "PAID_UNFULFILLABLE":
    case "FAILED":
      return "danger";
    case "CANCELLED":
    case "EXPIRED":
    case "IGNORED":
      return "neutral";
    default:
      return "accent";
  }
}

import { createHash, randomInt } from "node:crypto";

/** Ticket order lifecycle (D25). */
export const BOOKING_STATUSES = [
  "PENDING_PAYMENT",
  "PAYMENT_FAILED",
  "CONFIRMED",
  "EXPIRED",
  "CANCELLED",
  "PAID_UNFULFILLABLE",
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

/** Statuses that still hold seats and wait for a payment (a failed payment may be retried until expiry). */
export const AWAITING: readonly BookingStatus[] = ["PENDING_PAYMENT", "PAYMENT_FAILED"];

export const BOOKING_CHANNELS = ["WEB", "STAFF"] as const;
export type BookingChannel = (typeof BOOKING_CHANNELS)[number];

export type HistoryActor = "BUYER" | "STAFF" | "SYSTEM" | "GATEWAY";

/** Founder decision (D25.3): at most 20 tickets in one booking; no lifetime cap per customer. */
export const MAX_TICKETS_PER_BOOKING = 20;

export function isAwaiting(status: string): boolean {
  return (AWAITING as readonly string[]).includes(status);
}

/** Crockford base32 without I, L, O and U: easy to read out over the phone. */
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** `LPB-` and 8 random characters (40 bits); a collision is retried by the caller. */
export function newBookingReference(): string {
  let out = "LPB-";
  for (let index = 0; index < 8; index += 1) out += ALPHABET[randomInt(ALPHABET.length)];
  return out;
}

export const REFERENCE_PATTERN = /^LPB-[0-9A-HJKMNP-TV-Z]{8}$/;

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

/**
 * The stored form of an Idempotency-Key. Scoped to its channel and, for staff, to the staff member,
 * so two callers can never collide on the same key. The raw key is never stored.
 */
export function idempotencyKeyHash(channel: BookingChannel, caller: string, key: string): string {
  return sha256(`${channel}:${caller}:${key}`);
}

export interface CanonicalBookingRequest {
  readonly eventId: string;
  readonly buyerName: string;
  readonly buyerEmail: string;
  readonly buyerPhone: string;
  readonly items: readonly { ticketTypeId: string; quantity: number }[];
}

/** A hash of the normalised request: the same key sent with a different request is refused. */
export function requestHash(request: CanonicalBookingRequest): string {
  const items = [...request.items]
    .sort((a, b) => (a.ticketTypeId < b.ticketTypeId ? -1 : a.ticketTypeId > b.ticketTypeId ? 1 : 0))
    .map((item) => [item.ticketTypeId, item.quantity]);
  return sha256(
    JSON.stringify([request.eventId, request.buyerName, request.buyerEmail, request.buyerPhone, items]),
  );
}

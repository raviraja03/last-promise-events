/** Ticket and check-in rules (Phase 8, D26). */

export const TICKET_STATUSES = ["VALID", "CHECKED_IN", "CANCELLED"] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

export const CHECK_IN_RESULTS = [
  "ADMITTED",
  "DUPLICATE",
  "CANCELLED",
  "WRONG_EVENT",
  "NOT_OPEN",
  "CLOSED",
  "INVALID",
] as const;
export type CheckInResult = (typeof CHECK_IN_RESULTS)[number];

export const CHECK_IN_METHODS = ["SCAN", "MANUAL"] as const;
export type CheckInMethod = (typeof CHECK_IN_METHODS)[number];

/** Founder decision (D26): the gate opens 4 hours before the event starts and closes when it ends. */
export const CHECK_IN_OPENS_BEFORE_MS = 4 * 60 * 60 * 1000;

/** What a QR code holds: a version prefix and a 256-bit token. Nothing about the buyer or the event. */
export const QR_PREFIX = "LPT1.";
export const QR_PAYLOAD_PATTERN = /^LPT1\.([A-Za-z0-9_-]{43})$/;

/** The printed ticket number, typed at the gate when a code will not scan: booking reference + seat. */
export const TICKET_NUMBER_PATTERN = /^LPB-[0-9A-HJKMNP-TV-Z]{8}-\d{2}$/;

export const ticketNumber = (reference: string, seat: number) =>
  `${reference}-${String(seat).padStart(2, "0")}`;

/** Whether the gate is open for an event at `now`. */
export function gateState(
  event: { status: string; startsAt: Date; endsAt: Date },
  now: Date,
): "OPEN" | "NOT_OPEN" | "CLOSED" {
  if (event.status !== "PUBLISHED" || now >= event.endsAt) return "CLOSED";
  if (now.getTime() < event.startsAt.getTime() - CHECK_IN_OPENS_BEFORE_MS) return "NOT_OPEN";
  return "OPEN";
}

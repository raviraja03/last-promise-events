// Pure booking state machine. No imports, so it is unit-testable with node --test.

export type BookingStatus = "PENDING_VENDOR_CONFIRMATION" | "CONFIRMED" | "COMPLETED" | "CANCELLED_BY_CONSUMER" | "CANCELLED_BY_VENDOR";
export type BookingActor = "CONSUMER" | "BUSINESS";
export type BookingAction = "confirm" | "decline" | "complete" | "cancel";

type Rule = { from: BookingStatus[]; to: BookingStatus; reasonRequired: boolean };

const RULES: Record<BookingActor, Partial<Record<BookingAction, Rule>>> = {
  BUSINESS: {
    confirm: { from: ["PENDING_VENDOR_CONFIRMATION"], to: "CONFIRMED", reasonRequired: false },
    decline: { from: ["PENDING_VENDOR_CONFIRMATION"], to: "CANCELLED_BY_VENDOR", reasonRequired: true },
    complete: { from: ["CONFIRMED"], to: "COMPLETED", reasonRequired: false },
    cancel: { from: ["CONFIRMED"], to: "CANCELLED_BY_VENDOR", reasonRequired: true },
  },
  CONSUMER: {
    cancel: { from: ["PENDING_VENDOR_CONFIRMATION", "CONFIRMED"], to: "CANCELLED_BY_CONSUMER", reasonRequired: true },
  },
};

export function nextBookingStatus(actor: BookingActor, action: BookingAction, current: BookingStatus, options: { reason?: string; serviceDate?: string | null; today: string }) {
  const rule = RULES[actor][action];
  if (!rule || !rule.from.includes(current)) return { ok: false as const, error: "This booking cannot be changed that way in its current state." };
  if (rule.reasonRequired && !options.reason?.trim()) return { ok: false as const, error: "Please give a reason." };
  if (action === "complete" && options.serviceDate && options.serviceDate > options.today) return { ok: false as const, error: "A booking can be completed on or after its service date." };
  return { ok: true as const, to: rule.to };
}

export const isActiveBooking = (status: BookingStatus) => status === "PENDING_VENDOR_CONFIRMATION" || status === "CONFIRMED";

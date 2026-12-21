/** Shapes of the Phase 8 (D26) tickets and check-in API responses, and their display helpers. */

type BadgeTone = "neutral" | "accent" | "warning" | "danger" | "success";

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
export type CheckInMethod = "SCAN" | "MANUAL";
export type GateState = "OPEN" | "NOT_OPEN" | "CLOSED";

/** Printed ticket numbers: the booking reference plus the seat (e.g. LPB-7K3M9QXT-02). */
export const TICKET_NUMBER = /^LPB-[0-9A-HJKMNP-TV-Z]{8}-[0-9]{2}$/i;

export type TicketEvent = {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string;
  timezone: string;
} | null;

export type TicketSummary = {
  id: string;
  number: string;
  orderId: string;
  orderReference: string;
  eventId: string;
  event: TicketEvent;
  ticketTypeId: string;
  ticketTypeName: string;
  holderName: string;
  status: TicketStatus;
  issuedAt: string;
  checkedInAt: string | null;
  checkedInById: string | null;
  cancelledAt: string | null;
  cancelledById: string | null;
  cancelReason: string | null;
  reissued: boolean;
  version: number;
};

export type TicketDetail = TicketSummary & {
  checkedInByName: string | null;
  cancelledByName: string | null;
  checkIns: {
    id: string;
    result: CheckInResult;
    method: CheckInMethod;
    staffName: string | null;
    createdAt: string;
    undoneAt: string | null;
    undoneByName: string | null;
    undoReason: string | null;
  }[];
};

export type TicketQr = { number: string; payload: string; svg: string };

/** A booking's tickets as the booking detail shows them (null without tickets.read). */
export type BookingTicket = { id: string; number: string; ticketTypeName: string; status: TicketStatus };

export type ScanOutcome = {
  result: CheckInResult;
  admit: boolean;
  message: string;
  ticket: {
    id: string;
    number: string;
    holderName: string;
    ticketTypeName: string;
    status: TicketStatus;
    checkedInAt: string | null;
    checkedInByName: string | null;
  } | null;
};

export type GateEvent = {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string;
  timezone: string;
  gate: GateState;
  opensAt?: string;
  issued: number;
  checkedIn: number;
};

export type Attendance = {
  event: {
    id: string;
    title: string;
    startsAt: string;
    endsAt: string;
    timezone: string;
    gate: GateState;
  };
  totals: { issued: number; checkedIn: number; cancelled: number; notArrived: number };
  byTicketType: { ticketTypeName: string; issued: number; checkedIn: number; cancelled: number }[];
  byHour: { hour: string; count: number }[];
  scans: Partial<Record<CheckInResult, number>>;
  byStaff: { staffId: string; name: string | null; admitted: number }[];
};

export type CheckInLogEntry = {
  id: string;
  result: CheckInResult;
  method: CheckInMethod;
  createdAt: string;
  staffName: string | null;
  ticket: { id: string; number: string; holderName: string; ticketTypeName: string } | null;
  undoneAt: string | null;
  undoneByName: string | null;
  undoReason: string | null;
};

export function ticketTone(status: string): BadgeTone {
  switch (status) {
    case "VALID":
    case "OPEN":
      return "success";
    case "CHECKED_IN":
      return "accent";
    case "CANCELLED":
    case "CLOSED":
      return "danger";
    case "NOT_OPEN":
      return "warning";
    default:
      return "neutral";
  }
}

export function checkInTone(result: string): BadgeTone {
  switch (result) {
    case "ADMITTED":
      return "success";
    case "DUPLICATE":
    case "NOT_OPEN":
    case "CLOSED":
      return "warning";
    case "CANCELLED":
    case "WRONG_EVENT":
    case "INVALID":
      return "danger";
    default:
      return "neutral";
  }
}

export const GATE_LABELS: Record<GateState, string> = {
  OPEN: "Gate open",
  NOT_OPEN: "Gate not open yet",
  CLOSED: "Gate closed",
};

const QR_SVG =
  /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 \d+ \d+" shape-rendering="crispEdges" role="img" aria-label="Ticket QR code"><rect width="\d+" height="\d+" fill="#ffffff"\/><path fill="#000000" d="[MhvzZ0-9 -]*"\/><\/svg>$/;

/**
 * The API's QR SVG as an image URL. The markup is checked against the exact shape apps/api renders
 * (a rectangle and one path, no scripts or styles) and shown through <img>, never inserted as HTML.
 */
export function qrImageSource(svg: string): string | null {
  if (!QR_SVG.test(svg)) return null;
  return `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;
}

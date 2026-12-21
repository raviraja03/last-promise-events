/** Shapes of the Phase 9 (D27) support API responses, and their display helpers. */

import type { MessageSummary } from "./notification-types";

type BadgeTone = "neutral" | "accent" | "warning" | "danger" | "success";

export const SUPPORT_STATUSES = ["NEW", "OPEN", "WAITING_ON_CUSTOMER", "RESOLVED", "CLOSED"] as const;
export const SUPPORT_PRIORITIES = ["LOW", "NORMAL", "HIGH", "URGENT"] as const;
export const SUPPORT_CATEGORIES = ["BOOKING", "PAYMENT", "TICKET", "EVENT", "ACCOUNT", "OTHER"] as const;
export const SUPPORT_CHANNELS = ["WEB_FORM", "BOOKING", "PHONE", "EMAIL", "WALK_IN"] as const;
export const STAFF_CHANNELS = ["PHONE", "EMAIL", "WALK_IN"] as const;
export const SETTABLE_STATUSES = ["OPEN", "WAITING_ON_CUSTOMER"] as const;

export type SupportStatus = (typeof SUPPORT_STATUSES)[number];
export type SupportPriority = (typeof SUPPORT_PRIORITIES)[number];

export const CHANNEL_LABELS: Record<string, string> = {
  WEB_FORM: "Contact form",
  BOOKING: "Booking link",
  PHONE: "Phone",
  EMAIL: "E-mail",
  WALK_IN: "In person",
};

type Person = { id: string; fullName: string | null } | null;

export type SupportTicket = {
  id: string;
  number: string;
  subject: string;
  category: string;
  priority: SupportPriority;
  status: SupportStatus;
  channel: string;
  customer: { name: string; email: string | null; phone: string | null };
  orderId: string | null;
  orderReference: string | null;
  eventId: string | null;
  assignee: Person;
  createdBy: Person;
  escalation: { level: number; escalatedAt: string | null; escalatedBy: Person; reason: string | null };
  firstResponseAt: string | null;
  lastCustomerMessageAt: string | null;
  lastStaffReplyAt: string | null;
  resolvedAt: string | null;
  resolution: string | null;
  closedAt: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
};

export type SupportDetail = {
  ticket: SupportTicket;
  messages: {
    id: string;
    kind: "CUSTOMER_MESSAGE" | "PUBLIC_REPLY" | "INTERNAL_NOTE";
    body: string;
    author: Person;
    notificationMessageId: string | null;
    createdAt: string;
  }[];
  history: {
    id: string;
    action: "CREATED" | "STATUS" | "PRIORITY" | "ASSIGNED" | "ESCALATED";
    fromValue: string | null;
    toValue: string | null;
    actorType: "STAFF" | "CUSTOMER" | "SYSTEM";
    actor: Person;
    reason: string | null;
    createdAt: string;
  }[];
  communications: MessageSummary[];
};

export type SupportSummary = {
  open: number;
  unassigned: number;
  mine: number;
  escalated: number;
  urgent: number;
};

export const isOpenStatus = (status: string) => ["NEW", "OPEN", "WAITING_ON_CUSTOMER"].includes(status);

export function supportStatusTone(status: string): BadgeTone {
  switch (status) {
    case "NEW":
      return "accent";
    case "OPEN":
      return "warning";
    case "RESOLVED":
    case "CLOSED":
      return "success";
    default:
      return "neutral";
  }
}

export function priorityTone(priority: string): BadgeTone {
  switch (priority) {
    case "URGENT":
      return "danger";
    case "HIGH":
      return "warning";
    case "LOW":
      return "neutral";
    default:
      return "accent";
  }
}

export const MESSAGE_KIND_LABELS: Record<string, string> = {
  CUSTOMER_MESSAGE: "Customer",
  PUBLIC_REPLY: "Reply to customer",
  INTERNAL_NOTE: "Internal note",
};

/** Shapes of the Phase 9 (D27) notification API responses, and their display helpers. */

type BadgeTone = "neutral" | "accent" | "warning" | "danger" | "success";

export const CHANNELS = ["EMAIL", "SMS", "PUSH"] as const;
export type Channel = (typeof CHANNELS)[number];

export const MESSAGE_STATUSES = ["QUEUED", "SENDING", "SENT", "FAILED", "CANCELLED"] as const;
export type MessageStatus = (typeof MESSAGE_STATUSES)[number];

export const TEMPLATE_KEY = /^[a-z_]+(\.[a-z_]+){1,2}$/;

export const CHANNEL_LABELS: Record<Channel, string> = { EMAIL: "E-mail", SMS: "SMS", PUSH: "Push" };

export type TemplateSummary = {
  key: string;
  channel: Channel;
  name: string;
  description: string;
  audience: "CUSTOMER" | "STAFF";
  trigger: string;
  active: boolean;
  /** Why the workflow cannot be switched on yet (DLT, mobile app, founder approval…), or null. */
  locked: string | null;
  customised: boolean;
  version: number;
  updatedAt: string | null;
};

export type TemplateDetail = TemplateSummary & {
  subject: string | null;
  body: string;
  dltTemplateId: string | null;
  defaults: { subject: string | null; body: string };
  variables: {
    name: string;
    description: string;
    example: string | null;
    secret: boolean;
    optional: boolean;
  }[];
  attachments: string | null;
  updatedByName: string | null;
  preview: { subject: string | null; body: string };
};

export type MessageSummary = {
  id: string;
  templateKey: string;
  templateName: string;
  channel: Channel;
  audience: string;
  /** Masked: the full address is never shown. */
  recipient: string;
  subject: string | null;
  status: MessageStatus;
  attempts: number;
  maxAttempts: number;
  nextAttemptAt: string | null;
  lastErrorCode: string | null;
  lastError: string | null;
  provider: string | null;
  sourceType: string | null;
  sourceId: string | null;
  sentAt: string | null;
  failedAt: string | null;
  cancelledAt: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
};

export type MessageDetail = MessageSummary & {
  variables: Record<string, string>;
  secretVariables: string[];
  secretsHeld: boolean;
  attachmentCount: number;
  cancelledByName: string | null;
  attemptLog: {
    attempt: number;
    provider: string;
    outcome: "SENT" | "RETRY" | "FAILED";
    errorCode: string | null;
    errorMessage: string | null;
    durationMs: number;
    createdAt: string;
  }[];
};

export type Monitoring = {
  windowHours: number;
  queue: "poller" | "bullmq";
  providers: Record<Channel, string>;
  byStatus: Partial<Record<MessageStatus, number>>;
  byChannel: { channel: Channel; status: MessageStatus; count: number }[];
  backlog: number;
  oldestDueSeconds: number | null;
  attemptFailureRate: number | null;
  topErrors: { code: string; count: number }[];
};

export function messageTone(status: string): BadgeTone {
  switch (status) {
    case "SENT":
      return "success";
    case "FAILED":
      return "danger";
    case "QUEUED":
    case "SENDING":
      return "warning";
    default:
      return "neutral";
  }
}

export const attemptTone = (outcome: string): BadgeTone =>
  outcome === "SENT" ? "success" : outcome === "FAILED" ? "danger" : "warning";

/** Where a message came from, as an admin link when the caller can open it. */
export function sourceLink(sourceType: string | null, sourceId: string | null): string | null {
  if (!sourceId) return null;
  if (sourceType === "ticket_order") return `/bookings/${sourceId}`;
  if (sourceType === "support_ticket") return `/support/${sourceId}`;
  if (sourceType === "reconciliation_issue") return "/payments/reconciliation";
  return null;
}

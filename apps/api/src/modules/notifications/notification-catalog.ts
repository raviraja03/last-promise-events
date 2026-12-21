/**
 * The notification catalogue (D27): every template key, its channels, its allowed variables and its
 * default text. Staff may edit the text and switch a template on or off, but never the variables, and
 * never activate a workflow that is locked here (its business module is not ready or not approved).
 */

export const CHANNELS = ["EMAIL", "SMS", "PUSH"] as const;
export type Channel = (typeof CHANNELS)[number];
export const AUDIENCES = ["CUSTOMER", "STAFF"] as const;
export type Audience = (typeof AUDIENCES)[number];
export const MESSAGE_STATUSES = ["QUEUED", "SENDING", "SENT", "FAILED", "CANCELLED"] as const;
export type MessageStatus = (typeof MESSAGE_STATUSES)[number];

export interface VariableSpec {
  readonly name: string;
  readonly description: string;
  /** Example value for previews. */
  readonly example: string;
  /** Encrypted at rest, wiped after delivery, never shown in logs or previews; never in a subject. */
  readonly secret?: boolean;
  readonly optional?: boolean;
  /** Default 300 characters. */
  readonly maxLength?: number;
}

export interface ChannelDefault {
  /** E-mail subject or push title (not used for SMS). */
  readonly subject?: string;
  readonly body: string;
  readonly defaultActive: boolean;
}

export interface CatalogEntry {
  readonly key: string;
  readonly name: string;
  readonly description: string;
  readonly audience: Audience;
  /** When the workflow sends it. */
  readonly trigger: string;
  readonly variables: readonly VariableSpec[];
  readonly channels: Partial<Record<Channel, ChannelDefault>>;
  /** Set when the workflow may not be activated yet, with the reason. */
  readonly locked?: string;
  /** Attachments resolved at send time (e.g. ticket QR codes). */
  readonly attachments?: "ticket-qr";
}

/** SMS needs DLT registration (sender ID and approved templates); push needs the mobile app (D27). */
export const CHANNEL_LOCKS: Partial<Record<Channel, string>> = {
  SMS: "SMS waits for Indian DLT registration (sender ID and approved templates) and an SMS provider (D27).",
  PUSH: "Push waits for the mobile app integration and customer accounts (D8, D27).",
};

const SIGN_OFF = "\n\nLast Promise Events";
const BOOKING_VARS: readonly VariableSpec[] = [
  { name: "buyerName", description: "The buyer's name", example: "Asha Verma" },
  { name: "reference", description: "Booking reference", example: "LPB-7K3M9QXT" },
  { name: "eventTitle", description: "Event title", example: "Sunset Sufi Night" },
  {
    name: "eventStart",
    description: "Start date and time (event time zone)",
    example: "Sat 9 Jan 2027, 7:00 pm",
  },
];

export const CATALOG: readonly CatalogEntry[] = [
  {
    key: "account.staff_invitation",
    name: "Staff invitation",
    description: "Invites a new staff member to set their password.",
    audience: "STAFF",
    trigger: "A staff invitation is created.",
    locked:
      "Sent directly by staff sign-in (Phase 4, D22) so the link arrives at once; moving it onto this engine is a follow-up.",
    variables: [
      { name: "fullName", description: "Staff member's name", example: "Ravi Kumar" },
      {
        name: "link",
        description: "One-time invitation link",
        example: "https://admin.example/invite#…",
        secret: true,
      },
      { name: "expiresAt", description: "When the link expires", example: "Thu 7 Jan 2027, 6:00 pm" },
    ],
    channels: {
      EMAIL: {
        subject: "You're invited to Last Promise Events admin",
        body:
          "Hello {{fullName}},\n\nYou have been invited to the Last Promise Events admin panel. Set your password here (the link works once, until {{expiresAt}}):\n\n{{link}}" +
          SIGN_OFF,
        defaultActive: false,
      },
    },
  },
  {
    key: "account.staff_password_reset",
    name: "Staff password reset",
    description: "A password-reset link for a staff member.",
    audience: "STAFF",
    trigger: "A staff member asks to reset their password.",
    locked:
      "Sent directly by staff sign-in (Phase 4, D22) so the link arrives at once; moving it onto this engine is a follow-up.",
    variables: [
      { name: "fullName", description: "Staff member's name", example: "Ravi Kumar" },
      {
        name: "link",
        description: "One-time reset link",
        example: "https://admin.example/reset#…",
        secret: true,
      },
      { name: "expiresAt", description: "When the link expires", example: "Thu 7 Jan 2027, 6:30 pm" },
    ],
    channels: {
      EMAIL: {
        subject: "Reset your Last Promise Events admin password",
        body:
          "Hello {{fullName}},\n\nUse this link to choose a new password (it works once, until {{expiresAt}}):\n\n{{link}}\n\nIf you did not ask for this, ignore this e-mail." +
          SIGN_OFF,
        defaultActive: false,
      },
    },
  },
  {
    key: "account.customer_sign_in_code",
    name: "Customer sign-in code",
    description: "A one-time sign-in code for a customer.",
    audience: "CUSTOMER",
    trigger: "A customer signs in (customer accounts).",
    locked: "Customer accounts are not built yet (D8).",
    variables: [
      { name: "code", description: "One-time code", example: "••••••", secret: true },
      { name: "minutes", description: "Minutes the code stays valid", example: "10" },
    ],
    channels: {
      EMAIL: {
        subject: "Your Last Promise Events sign-in code",
        body:
          "Your sign-in code is {{code}}. It expires in {{minutes}} minutes. Never share it with anyone." +
          SIGN_OFF,
        defaultActive: false,
      },
      SMS: {
        body: "{{code}} is your Last Promise Events sign-in code. Valid {{minutes}} min. Do not share it.",
        defaultActive: false,
      },
    },
  },
  {
    key: "booking.confirmed",
    name: "Booking confirmation",
    description: "Tells the buyer their booking is confirmed.",
    audience: "CUSTOMER",
    trigger: "A booking becomes confirmed (payment captured, or a free booking).",
    variables: [
      ...BOOKING_VARS,
      { name: "ticketCount", description: "Number of tickets", example: "2" },
      { name: "total", description: "Total paid", example: "₹1,000.00" },
    ],
    channels: {
      EMAIL: {
        subject: "Booking confirmed: {{eventTitle}} ({{reference}})",
        body:
          "Hello {{buyerName}},\n\nYour booking {{reference}} for {{eventTitle}} on {{eventStart}} is confirmed: {{ticketCount}} ticket(s), total {{total}}.\n\nYour tickets follow in a separate e-mail." +
          SIGN_OFF,
        defaultActive: true,
      },
      SMS: {
        body: "Booking {{reference}} confirmed: {{ticketCount}} ticket(s) for {{eventTitle}}, {{eventStart}}. - Last Promise Events",
        defaultActive: false,
      },
      PUSH: {
        subject: "Booking confirmed",
        body: "{{eventTitle}}, {{eventStart}}: {{ticketCount}} ticket(s).",
        defaultActive: false,
      },
    },
  },
  {
    key: "payment.captured",
    name: "Payment confirmation",
    description: "Confirms the payment the gateway captured.",
    audience: "CUSTOMER",
    trigger: "The payment gateway confirms a captured payment for a booking.",
    variables: [...BOOKING_VARS, { name: "amount", description: "Amount captured", example: "₹1,000.00" }],
    channels: {
      EMAIL: {
        subject: "Payment received for {{reference}}",
        body:
          "Hello {{buyerName}},\n\nWe received your payment of {{amount}} for booking {{reference}} ({{eventTitle}}, {{eventStart}}). Thank you." +
          SIGN_OFF,
        defaultActive: true,
      },
      SMS: {
        body: "Payment of {{amount}} received for booking {{reference}}. - Last Promise Events",
        defaultActive: false,
      },
    },
  },
  {
    key: "booking.cancelled",
    name: "Booking cancellation",
    description: "Tells the buyer a booking was cancelled.",
    audience: "CUSTOMER",
    trigger: "A booking is cancelled by the buyer or by staff.",
    variables: [
      ...BOOKING_VARS,
      {
        name: "reason",
        description: "Why it was cancelled",
        example: "Cancelled at your request",
        maxLength: 500,
      },
    ],
    channels: {
      EMAIL: {
        subject: "Booking cancelled: {{reference}}",
        body:
          "Hello {{buyerName}},\n\nYour booking {{reference}} for {{eventTitle}} on {{eventStart}} has been cancelled.\n\nReason: {{reason}}" +
          SIGN_OFF,
        defaultActive: true,
      },
      SMS: {
        body: "Booking {{reference}} for {{eventTitle}} has been cancelled. - Last Promise Events",
        defaultActive: false,
      },
    },
  },
  {
    key: "refund.updated",
    name: "Refund update",
    description: "Tells the buyer about their refund.",
    audience: "CUSTOMER",
    trigger: "A refund is started, completed or refused.",
    locked: "Refunds are not built: fees, GST and refund policy wait for D11 and the CA review.",
    variables: [
      ...BOOKING_VARS,
      { name: "amount", description: "Refund amount", example: "₹1,000.00" },
      { name: "status", description: "Refund status", example: "processed" },
    ],
    channels: {
      EMAIL: {
        subject: "Refund {{status}} for {{reference}}",
        body:
          "Hello {{buyerName}},\n\nYour refund of {{amount}} for booking {{reference}} is {{status}}." +
          SIGN_OFF,
        defaultActive: false,
      },
      SMS: {
        body: "Refund of {{amount}} for {{reference}} is {{status}}. - Last Promise Events",
        defaultActive: false,
      },
    },
  },
  {
    key: "ticket.delivered",
    name: "Ticket delivery",
    description: "Sends the buyer their tickets, with one QR code per ticket attached.",
    audience: "CUSTOMER",
    trigger: "Tickets are issued for a confirmed booking.",
    attachments: "ticket-qr",
    variables: [
      ...BOOKING_VARS,
      { name: "ticketCount", description: "Number of tickets", example: "2" },
      {
        name: "ticketNumbers",
        description: "Ticket numbers, one per line",
        example: "LPB-7K3M9QXT-01\nLPB-7K3M9QXT-02",
        maxLength: 2000,
      },
    ],
    channels: {
      EMAIL: {
        subject: "Your tickets for {{eventTitle}}",
        body:
          "Hello {{buyerName}},\n\nYour {{ticketCount}} ticket(s) for {{eventTitle}} on {{eventStart}} are attached, one QR code per ticket. Show each code at the gate; it admits one person once.\n\nTicket numbers:\n{{ticketNumbers}}\n\nDo not share your QR codes: whoever shows a code first is admitted." +
          SIGN_OFF,
        defaultActive: true,
      },
      SMS: {
        body: "Your {{ticketCount}} ticket(s) for {{eventTitle}} were sent to your e-mail. Booking {{reference}}. - Last Promise Events",
        defaultActive: false,
      },
      PUSH: {
        subject: "Your tickets are ready",
        body: "{{ticketCount}} ticket(s) for {{eventTitle}}.",
        defaultActive: false,
      },
    },
  },
  {
    key: "event.reminder",
    name: "Event reminder",
    description: "Reminds the buyer about their event, 24 hours before it starts.",
    audience: "CUSTOMER",
    trigger: "24 hours before the event starts, for each confirmed booking.",
    locked: "Awaiting the founder's approval to send reminders (D27).",
    variables: [...BOOKING_VARS, { name: "ticketCount", description: "Number of tickets", example: "2" }],
    channels: {
      EMAIL: {
        subject: "Tomorrow: {{eventTitle}}",
        body:
          "Hello {{buyerName}},\n\nA reminder that {{eventTitle}} starts {{eventStart}}. You have {{ticketCount}} ticket(s) on booking {{reference}}; keep your QR codes ready." +
          SIGN_OFF,
        defaultActive: false,
      },
      SMS: {
        body: "Reminder: {{eventTitle}} starts {{eventStart}}. Booking {{reference}}. - Last Promise Events",
        defaultActive: false,
      },
      PUSH: {
        subject: "Tomorrow: {{eventTitle}}",
        body: "Starts {{eventStart}}. Keep your QR codes ready.",
        defaultActive: false,
      },
    },
  },
  {
    key: "ops.reconciliation_issue",
    name: "Operational alert: payment issue",
    description: "Alerts operations that payment reconciliation opened an issue.",
    audience: "STAFF",
    trigger: "Reconciliation or a webhook opens a payment issue (sent to NOTIFICATION_OPS_EMAIL).",
    variables: [
      { name: "kind", description: "Issue kind", example: "AMOUNT_MISMATCH" },
      {
        name: "reference",
        description: "Booking reference, if any",
        example: "LPB-7K3M9QXT",
        optional: true,
      },
      {
        name: "link",
        description: "Admin page for the issue",
        example: "https://admin.example/payments/reconciliation",
      },
    ],
    channels: {
      EMAIL: {
        subject: "[Payments] Reconciliation issue: {{kind}}",
        body:
          "A payment reconciliation issue was opened: {{kind}} (booking {{reference}}).\n\nReview it in the admin panel: {{link}}" +
          SIGN_OFF,
        defaultActive: true,
      },
    },
  },
  {
    key: "support.ticket_received",
    name: "Support request received",
    description: "Acknowledges a customer's support request.",
    audience: "CUSTOMER",
    trigger: "A customer raises a support request (contact form or booking link).",
    variables: [
      { name: "customerName", description: "Customer's name", example: "Asha Verma" },
      { name: "number", description: "Support ticket number", example: "LPS-4F7K2M9Q" },
      { name: "subject", description: "Their subject", example: "Change of seats", maxLength: 200 },
    ],
    channels: {
      EMAIL: {
        subject: "We received your request {{number}}",
        body:
          'Hello {{customerName}},\n\nWe received your request "{{subject}}" and will get back to you soon. Your reference is {{number}}.' +
          SIGN_OFF,
        defaultActive: true,
      },
    },
  },
  {
    key: "support.reply",
    name: "Support reply",
    description: "Carries a support agent's reply to the customer.",
    audience: "CUSTOMER",
    trigger: "Staff reply to a support ticket.",
    variables: [
      { name: "customerName", description: "Customer's name", example: "Asha Verma" },
      { name: "number", description: "Support ticket number", example: "LPS-4F7K2M9Q" },
      { name: "subject", description: "Ticket subject", example: "Change of seats", maxLength: 200 },
      { name: "message", description: "The reply", example: "We have moved your seats.", maxLength: 5000 },
    ],
    channels: {
      EMAIL: {
        subject: "Re: {{subject}} [{{number}}]",
        body: "Hello {{customerName}},\n\n{{message}}\n\nReference: {{number}}" + SIGN_OFF,
        defaultActive: true,
      },
    },
  },
  {
    key: "support.ticket_resolved",
    name: "Support request resolved",
    description: "Tells the customer their request is resolved.",
    audience: "CUSTOMER",
    trigger: "Staff resolve a support ticket.",
    variables: [
      { name: "customerName", description: "Customer's name", example: "Asha Verma" },
      { name: "number", description: "Support ticket number", example: "LPS-4F7K2M9Q" },
      { name: "subject", description: "Ticket subject", example: "Change of seats", maxLength: 200 },
      { name: "resolution", description: "What was done", example: "Seats moved to row C.", maxLength: 2000 },
    ],
    channels: {
      EMAIL: {
        subject: "Resolved: {{subject}} [{{number}}]",
        body:
          "Hello {{customerName}},\n\nYour request {{number}} is resolved:\n\n{{resolution}}\n\nIf anything is still wrong, contact us quoting {{number}}." +
          SIGN_OFF,
        defaultActive: true,
      },
    },
  },
  {
    key: "support.ticket_escalated",
    name: "Support escalation",
    description: "Tells the staff member a ticket was escalated to them.",
    audience: "STAFF",
    trigger: "A support ticket is escalated (sent to the new assignee).",
    variables: [
      { name: "number", description: "Support ticket number", example: "LPS-4F7K2M9Q" },
      { name: "subject", description: "Ticket subject", example: "Change of seats", maxLength: 200 },
      { name: "priority", description: "Priority", example: "HIGH" },
      {
        name: "reason",
        description: "Why it was escalated",
        example: "Customer waiting 3 days",
        maxLength: 500,
      },
      { name: "link", description: "Admin page for the ticket", example: "https://admin.example/support/…" },
    ],
    channels: {
      EMAIL: {
        subject: "[Support] Escalated to you: {{number}} ({{priority}})",
        body:
          'Support ticket {{number}} "{{subject}}" was escalated to you.\n\nReason: {{reason}}\n\nOpen it: {{link}}' +
          SIGN_OFF,
        defaultActive: true,
      },
    },
  },
];

const BY_KEY = new Map(CATALOG.map((entry) => [entry.key, entry]));

export function catalogEntry(key: string): CatalogEntry | undefined {
  return BY_KEY.get(key);
}

/** Why a template may not be activated, or null when it may. */
export function lockReason(entry: CatalogEntry, channel: Channel): string | null {
  return entry.locked ?? CHANNEL_LOCKS[channel] ?? null;
}

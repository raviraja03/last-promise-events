/**
 * Pure event rules (Phase 5, D23): the lifecycle table and the publish-readiness check. No I/O, so the
 * service, the admin UI's checklist and the tests agree.
 */

export const EVENT_STATUSES = ["DRAFT", "IN_REVIEW", "PUBLISHED", "UNPUBLISHED", "ARCHIVED"] as const;
export type EventStatus = (typeof EVENT_STATUSES)[number];

export type EventAction = "submit" | "withdraw" | "reject" | "publish" | "unpublish" | "archive";

/**
 * Who may move an event where. Cancel, postpone and complete arrive with booking (they trigger refunds
 * and customer messages); founder decision for Phase 5.
 */
export const TRANSITIONS: Readonly<
  Record<
    EventAction,
    {
      readonly from: readonly EventStatus[];
      readonly to: EventStatus;
      readonly permission: string;
      readonly reasonRequired: boolean;
    }
  >
> = {
  submit: { from: ["DRAFT"], to: "IN_REVIEW", permission: "events.update", reasonRequired: false },
  withdraw: { from: ["IN_REVIEW"], to: "DRAFT", permission: "events.update", reasonRequired: false },
  reject: { from: ["IN_REVIEW"], to: "DRAFT", permission: "events.publish", reasonRequired: true },
  publish: {
    from: ["IN_REVIEW", "UNPUBLISHED"],
    to: "PUBLISHED",
    permission: "events.publish",
    reasonRequired: false,
  },
  unpublish: { from: ["PUBLISHED"], to: "UNPUBLISHED", permission: "events.publish", reasonRequired: true },
  archive: {
    from: ["DRAFT", "UNPUBLISHED"],
    to: "ARCHIVED",
    permission: "events.archive",
    reasonRequired: true,
  },
};

/** Content edits (details, schedule, media, tags, tickets) are allowed in these states only. */
export const EDITABLE_STATUSES: readonly EventStatus[] = ["DRAFT", "PUBLISHED", "UNPUBLISHED"];

export interface ReadinessInput {
  readonly title: string;
  readonly summary: string;
  readonly description: string;
  readonly venueId: string | null;
  readonly coverMediaId: string | null;
  readonly startsAt: Date;
  readonly endsAt: Date;
  readonly capacity: number | null;
  readonly ticketTypes: readonly {
    readonly isActive: boolean;
    readonly capacity: number;
    readonly salesEndAt: Date | null;
  }[];
}

export interface ReadinessProblem {
  readonly field: string;
  readonly message: string;
}

/** Minimum description length for a public listing (a sentence or two, not a placeholder). */
export const MIN_PUBLIC_DESCRIPTION = 50;

/** What still blocks submitting or publishing. Empty when the event may go live. */
export function readinessProblems(event: ReadinessInput, now: Date): ReadinessProblem[] {
  const problems: ReadinessProblem[] = [];
  if (event.description.trim().length < MIN_PUBLIC_DESCRIPTION) {
    problems.push({
      field: "description",
      message: `Write a description of at least ${MIN_PUBLIC_DESCRIPTION} characters.`,
    });
  }
  if (!event.venueId) problems.push({ field: "venueId", message: "Choose a venue." });
  if (!event.coverMediaId) problems.push({ field: "coverMediaId", message: "Choose a cover image." });
  if (event.startsAt.getTime() <= now.getTime()) {
    problems.push({ field: "startsAt", message: "The event must start in the future." });
  }
  const active = event.ticketTypes.filter((ticket) => ticket.isActive);
  if (active.length === 0)
    problems.push({ field: "ticketTypes", message: "Add at least one active ticket type." });
  const total = active.reduce((sum, ticket) => sum + ticket.capacity, 0);
  if (event.capacity !== null && total > event.capacity) {
    problems.push({
      field: "ticketTypes",
      message: `Ticket quantities (${total}) exceed the event capacity (${event.capacity}).`,
    });
  }
  if (active.some((ticket) => ticket.salesEndAt && ticket.salesEndAt.getTime() > event.endsAt.getTime())) {
    problems.push({ field: "ticketTypes", message: "Ticket sales must end by the time the event ends." });
  }
  return problems;
}

/** Video links: YouTube and Vimeo over https only (embedded later by the customer apps). */
export const VIDEO_URL_PATTERN =
  /^https:\/\/(?:www\.)?(?:youtube\.com\/watch\?v=[\w-]{6,20}(?:&[\w=&-]*)?|youtu\.be\/[\w-]{6,20}|vimeo\.com\/\d{4,12})$/;

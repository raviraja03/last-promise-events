/** Response shapes of the apps/api catalogue, events, media and CMS endpoints (Phase 5, D23). */

export type EventStatus = "DRAFT" | "IN_REVIEW" | "PUBLISHED" | "UNPUBLISHED" | "ARCHIVED";
export type CmsStatus = "DRAFT" | "PUBLISHED" | "UNPUBLISHED" | "ARCHIVED";

export const EVENT_STATUSES: readonly EventStatus[] = [
  "DRAFT",
  "IN_REVIEW",
  "PUBLISHED",
  "UNPUBLISHED",
  "ARCHIVED",
];

export const STATUS_BADGE: Record<EventStatus, "neutral" | "accent" | "success" | "warning" | "danger"> = {
  DRAFT: "neutral",
  IN_REVIEW: "accent",
  PUBLISHED: "success",
  UNPUBLISHED: "warning",
  ARCHIVED: "danger",
};

export const statusLabel = (status: string) => status.replace("_", " ").toLowerCase();

export type City = {
  id: string;
  slug: string;
  name: string;
  state: string;
  timezone: string;
  isActive: boolean;
};

export type Category = {
  id: string;
  parentId: string | null;
  slug: string;
  name: string;
  description: string | null;
  sortOrder: number;
  isActive: boolean;
};
export type CategoryNode = Category & { children: Category[] };

export type Tag = { id: string; slug: string; name: string };

export type Venue = {
  id: string;
  cityId: string;
  city: { id: string; name: string; slug: string };
  slug: string;
  name: string;
  addressLine1: string;
  addressLine2: string | null;
  locality: string | null;
  pin: string;
  latitude: number | null;
  longitude: number | null;
  capacity: number | null;
  facilities: string[];
  accessibilityNotes: string | null;
  mapUrl: string | null;
  isActive: boolean;
};

export type Media = {
  id: string;
  url: string;
  mimeType: string;
  byteSize: number;
  width: number;
  height: number;
  originalName: string;
  altText: string | null;
  createdAt: string;
};

export type EventSummary = {
  id: string;
  slug: string;
  title: string;
  status: EventStatus;
  startsAt: string;
  endsAt: string;
  timezone: string;
  category: { id: string; name: string };
  city: { id: string; name: string };
  venue: { id: string; name: string } | null;
  ticketTypeCount: number;
  updatedAt: string;
  version: number;
};

export type TicketKind = "GENERAL" | "VIP" | "EARLY_BIRD" | "GROUP" | "COMPLIMENTARY";
export const TICKET_KINDS: readonly TicketKind[] = ["GENERAL", "VIP", "EARLY_BIRD", "GROUP", "COMPLIMENTARY"];

export type TicketType = {
  id: string;
  name: string;
  kind: TicketKind;
  description: string | null;
  priceMinor: number;
  currency: string;
  capacity: number;
  minPerOrder: number;
  maxPerOrder: number;
  salesStartAt: string | null;
  salesEndAt: string | null;
  sortOrder: number;
  isActive: boolean;
};

export type EventDetail = {
  id: string;
  slug: string;
  title: string;
  summary: string;
  description: string;
  status: EventStatus;
  timezone: string;
  startsAt: string;
  endsAt: string;
  capacity: number | null;
  seoTitle: string | null;
  seoDescription: string | null;
  publishedAt: string | null;
  archivedAt: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
  category: { id: string; name: string; slug: string };
  city: { id: string; name: string; slug: string };
  venue: { id: string; name: string; slug: string; capacity: number | null } | null;
  cover: Media | null;
  schedules: { id: string; title: string; description: string | null; startsAt: string; endsAt: string }[];
  gallery: {
    id: string;
    kind: "IMAGE" | "VIDEO";
    caption: string | null;
    media: Media | null;
    videoUrl: string | null;
  }[];
  tags: { id: string; name: string; slug: string }[];
  ticketTypes: TicketType[];
  /** Publishing checks that fail; empty when the event can be published. */
  readiness: { field: string; message: string }[];
};

export type AuditRow = {
  id: string;
  occurredAt: string;
  actorStaffId: string | null;
  action: string;
  permissionKey: string | null;
  reason: string | null;
  before?: unknown;
  after?: unknown;
};

export type EventHistory = {
  statusHistory: {
    id: string;
    fromStatus: string | null;
    toStatus: string;
    reason: string | null;
    actorId: string | null;
    createdAt: string;
  }[];
  audit: AuditRow[];
};

/** A CMS row: the fields common to every collection, plus the collection's own fields. */
export type CmsItem = {
  id: string;
  status: CmsStatus;
  version: number;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  /** Publishing checks that fail, by field; empty when it can be published. */
  readiness?: Record<string, string>;
  [field: string]: unknown;
};

/** The image URL admin-web serves (through its own origin, so the strict CSP holds). */
export const previewUrl = (mediaId: string) => `/media/${mediaId}/file`;

/** Category options with subcategories indented under their parent. */
export function categoryOptions(tree: readonly CategoryNode[], activeOnly: boolean) {
  return tree
    .filter((parent) => !activeOnly || parent.isActive)
    .flatMap((parent) => [
      { value: parent.id, label: parent.name },
      ...parent.children
        .filter((child) => !activeOnly || child.isActive)
        .map((child) => ({ value: child.id, label: `${parent.name} › ${child.name}` })),
    ]);
}

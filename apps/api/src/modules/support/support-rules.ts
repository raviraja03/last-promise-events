import { randomInt } from "node:crypto";

import type { Principal } from "../../common/auth/index.js";
import { ApiException, ErrorCode } from "../../common/http/index.js";
import type { ResourceRef, ScopeFilter } from "../rbac/index.js";

/** Support tickets (D27). Values match the support_tickets CHECK constraints. */
export const SUPPORT_CATEGORIES = ["BOOKING", "PAYMENT", "TICKET", "EVENT", "ACCOUNT", "OTHER"] as const;
export const SUPPORT_PRIORITIES = ["LOW", "NORMAL", "HIGH", "URGENT"] as const;
export const SUPPORT_STATUSES = ["NEW", "OPEN", "WAITING_ON_CUSTOMER", "RESOLVED", "CLOSED"] as const;
export const SUPPORT_CHANNELS = ["WEB_FORM", "BOOKING", "PHONE", "EMAIL", "WALK_IN"] as const;
/** Channels staff record a ticket under; WEB_FORM and BOOKING are the customer's own. */
export const STAFF_CHANNELS = ["PHONE", "EMAIL", "WALK_IN"] as const;
export const MESSAGE_KINDS = ["CUSTOMER_MESSAGE", "PUBLIC_REPLY", "INTERNAL_NOTE"] as const;

export type SupportCategory = (typeof SUPPORT_CATEGORIES)[number];
export type SupportPriority = (typeof SUPPORT_PRIORITIES)[number];
export type SupportStatus = (typeof SUPPORT_STATUSES)[number];
export type SupportChannel = (typeof SUPPORT_CHANNELS)[number];

/** Statuses staff may set directly; resolving, closing and reopening have their own steps. */
export const SETTABLE_STATUSES = ["OPEN", "WAITING_ON_CUSTOMER"] as const;
export const OPEN_STATUSES: readonly SupportStatus[] = ["NEW", "OPEN", "WAITING_ON_CUSTOMER"];
export const MAX_ESCALATION_LEVEL = 5;

export const isOpen = (status: string): boolean => (OPEN_STATUSES as readonly string[]).includes(status);

/** Crockford base32 without I, L, O and U, as booking references: easy to read out over the phone. */
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
export const SUPPORT_NUMBER_PATTERN = /^LPS-[0-9A-HJKMNP-TV-Z]{8}$/;

/** `LPS-` and 8 random characters (40 bits); a collision is retried by the caller. */
export function newSupportNumber(): string {
  let out = "LPS-";
  for (let index = 0; index < 8; index += 1) out += ALPHABET[randomInt(ALPHABET.length)];
  return out;
}

/** ADR-007 scopes on a ticket: ASSIGNED_LEAD = assigned to me; OWNED_RECORD = I recorded it. */
export const ticketRef = (row: { assigneeId: string | null; createdById: string | null }): ResourceRef => ({
  assigneeId: row.assigneeId,
  ownerId: row.createdById,
});

/** The Prisma filter for the tickets a scope covers (the CRM's rule, applied to support tickets). */
export function ticketScopeWhere(filter: ScopeFilter, principal: Principal): Record<string, unknown> {
  const none = { id: { in: [] as string[] } };
  if (filter.deny.global) return none;
  const parts: Record<string, unknown>[] = [];
  if (!filter.allow.global) {
    const any: Record<string, unknown>[] = [];
    if (filter.allow.assignedToSelf) any.push({ assigneeId: principal.id });
    if (filter.allow.ownedBySelf) any.push({ createdById: principal.id });
    parts.push(any.length > 0 ? { OR: any } : none);
  }
  if (filter.deny.assignedToSelf) parts.push({ NOT: { assigneeId: principal.id } });
  if (filter.deny.ownedBySelf) parts.push({ NOT: { createdById: principal.id } });
  return parts.length > 0 ? { AND: parts } : {};
}

export function supportConflict(code: string, message: string, path = "ticket"): ApiException {
  return new ApiException(ErrorCode.CONFLICT, { message, details: [{ path, message, code }] });
}

/** Neutral text for a customer-facing e-mail: one line, trimmed (the subject goes into a mail subject). */
export const oneLine = (text: string, max: number): string => text.replace(/\s+/g, " ").trim().slice(0, max);

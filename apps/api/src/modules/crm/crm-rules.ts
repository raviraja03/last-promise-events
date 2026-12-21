/**
 * CRM rules (Phase 6, D24). Pure: constants, arithmetic and query helpers, no I/O. The CHECK
 * constraints in the migration enforce the same value sets at the database.
 */
import type { Principal } from "../../common/auth/index.js";
import type { ScopeFilter } from "../rbac/index.js";

export const LEAD_STAGES = [
  "NEW",
  "CONTACTED",
  "QUALIFIED",
  "PROPOSAL",
  "NEGOTIATION",
  "WON",
  "LOST",
] as const;
export type LeadStage = (typeof LEAD_STAGES)[number];
/** Stages a lead can move between freely; WON and LOST close it. */
export const OPEN_STAGES: readonly LeadStage[] = ["NEW", "CONTACTED", "QUALIFIED", "PROPOSAL", "NEGOTIATION"];

export const LEAD_SOURCES = [
  "WEBSITE",
  "PHONE",
  "EMAIL",
  "WHATSAPP",
  "WALK_IN",
  "REFERRAL",
  "SOCIAL",
  "EVENT",
  "OTHER",
] as const;
export type LeadSource = (typeof LEAD_SOURCES)[number];

export const CUSTOMER_KINDS = ["INDIVIDUAL", "COMPANY"] as const;
export const REQUIREMENT_CATEGORIES = [
  "VENUE",
  "CATERING",
  "DECOR",
  "AV",
  "ENTERTAINMENT",
  "PHOTOGRAPHY",
  "LOGISTICS",
  "STAFFING",
  "GUEST_MANAGEMENT",
  "OTHER",
] as const;
export type RequirementCategory = (typeof REQUIREMENT_CATEGORIES)[number];
export const REQUIREMENT_STATUSES = ["OPEN", "CONFIRMED", "NOT_NEEDED"] as const;
export const INTERACTION_KINDS = ["CALL", "EMAIL", "MEETING", "WHATSAPP", "SITE_VISIT", "OTHER"] as const;
export const INTERACTION_DIRECTIONS = ["INBOUND", "OUTBOUND"] as const;
export const FOLLOW_UP_STATUSES = ["OPEN", "DONE", "CANCELLED"] as const;
export const PROPOSAL_STATUSES = ["DRAFT", "SENT", "ACCEPTED", "REJECTED", "WITHDRAWN"] as const;
export type ProposalStatus = (typeof PROPOSAL_STATUSES)[number];

/** Subjects that notes, follow-ups and attachments can belong to (crm_* subject_type CHECKs). */
export const NOTE_SUBJECTS = ["enquiry", "lead", "customer", "project"] as const;
export const FOLLOW_UP_SUBJECTS = ["enquiry", "lead"] as const;
export const ATTACHMENT_SUBJECTS = ["enquiry", "lead", "project"] as const;
export type SubjectType = (typeof NOTE_SUBJECTS)[number];

/** E.164, as the website's enquiry form stores phones. */
export const E164_PATTERN = /^\+[1-9][0-9]{7,14}$/;

export function normaliseEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * A phone as E.164 for matching duplicates. Indian numbers are often typed without the country code:
 * a bare 10-digit number starting 6-9 gets +91. Anything else must already be E.164.
 */
export function normalisePhone(phone: string): string | null {
  const compact = phone.replace(/[\s().-]/g, "");
  if (E164_PATTERN.test(compact)) return compact;
  if (/^[6-9][0-9]{9}$/.test(compact)) return `+91${compact}`;
  if (/^0[6-9][0-9]{9}$/.test(compact)) return `+91${compact.slice(1)}`;
  return null;
}

// ─── Proposal arithmetic (all integers, paise) ─────────────────────────────────────────────────────

export interface ProposalLine {
  readonly quantity: number;
  readonly unitPriceMinor: bigint;
  /** Basis points entered by staff (1800 = 18%). No default rate is assumed (D24). */
  readonly taxRateBp: number;
}

/** Tax on one line: subtotal × rate, rounded half up to the paisa. */
export function lineTax(line: ProposalLine): bigint {
  const subtotal = line.unitPriceMinor * BigInt(line.quantity);
  return (subtotal * BigInt(line.taxRateBp) + 5_000n) / 10_000n;
}

export function proposalTotals(lines: readonly ProposalLine[]): {
  subtotalMinor: bigint;
  taxMinor: bigint;
  totalMinor: bigint;
} {
  let subtotalMinor = 0n;
  let taxMinor = 0n;
  for (const line of lines) {
    subtotalMinor += line.unitPriceMinor * BigInt(line.quantity);
    taxMinor += lineTax(line);
  }
  return { subtotalMinor, taxMinor, totalMinor: subtotalMinor + taxMinor };
}

// ─── Scope helpers ─────────────────────────────────────────────────────────────────────────────────

/**
 * The record-level part of a scope filter for CRM records, where ASSIGNED_LEAD means "assigned to me"
 * and OWNED_RECORD "owned by me" (department, city and event scopes do not apply to CRM records).
 * Returns the conditions to OR together, or null when the filter is global (no restriction).
 */
export interface RecordScope {
  readonly global: boolean;
  readonly assigned: boolean;
  readonly owned: boolean;
  /** Explicit DENY at ASSIGNED_LEAD / OWNED_RECORD: exclude my assigned / owned records. */
  readonly denyAssigned: boolean;
  readonly denyOwned: boolean;
  readonly denyAll: boolean;
}

export function recordScope(filter: ScopeFilter): RecordScope {
  return {
    global: filter.allow.global,
    assigned: filter.allow.assignedToSelf,
    owned: filter.allow.ownedBySelf,
    denyAssigned: filter.deny.assignedToSelf,
    denyOwned: filter.deny.ownedBySelf,
    denyAll: filter.deny.global,
  };
}

/**
 * Builds a Prisma `where` from a record scope, given how "assigned to me" and "owned by me" are
 * expressed for the model. A grant with neither global nor a self scope covers nothing.
 */
export function scopeWhere<W extends object>(
  scope: RecordScope,
  principal: Principal,
  build: { assigned: (staffId: string) => W; owned: (staffId: string) => W; none: W },
): W {
  const parts: W[] = [];
  if (scope.denyAll) return build.none;
  if (!scope.global) {
    const any: W[] = [];
    if (scope.assigned) any.push(build.assigned(principal.id));
    if (scope.owned) any.push(build.owned(principal.id));
    parts.push(any.length > 0 ? ({ OR: any } as W) : build.none);
  }
  if (scope.denyAssigned) parts.push({ NOT: build.assigned(principal.id) } as W);
  if (scope.denyOwned) parts.push({ NOT: build.owned(principal.id) } as W);
  return (parts.length > 0 ? { AND: parts } : {}) as W;
}

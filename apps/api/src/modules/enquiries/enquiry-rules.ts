/**
 * Enquiry rules (Phase 6, D24). The value sets are the website's: they mirror the CHECK constraints of
 * `event_enquiries` (migration 20261117090000), which this module never changes.
 */
import type { LeadStage } from "../crm/index.js";

export const ENQUIRY_STATUSES = [
  "NEW",
  "CONTACTED",
  "QUALIFIED",
  "PROPOSAL_SENT",
  "NEGOTIATION",
  "CONFIRMED",
  "LOST",
  "ARCHIVED",
] as const;
export type EnquiryStatus = (typeof ENQUIRY_STATUSES)[number];

export const ENQUIRY_PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"] as const;
export type EnquiryPriority = (typeof ENQUIRY_PRIORITIES)[number];

export const SERVICE_CATEGORIES = [
  "weddings",
  "corporate-events",
  "private-events",
  "destination-events",
  "digital-experiences",
] as const;
export const BUDGET_BANDS = [
  "under-10-lakh",
  "10-25-lakh",
  "25-50-lakh",
  "50-lakh-1-crore",
  "over-1-crore",
  "undecided",
] as const;
export const VENUE_STATUSES = ["booked", "not-booked", "undecided"] as const;
export const CONTACT_METHODS = ["email", "phone", "whatsapp"] as const;

/** Manual triage moves (D24). Once converted to a lead, the lead drives the status (see LEAD_TO_ENQUIRY). */
export const ENQUIRY_TRANSITIONS: Readonly<Record<EnquiryStatus, readonly EnquiryStatus[]>> = {
  NEW: ["CONTACTED", "QUALIFIED", "LOST", "ARCHIVED"],
  CONTACTED: ["QUALIFIED", "LOST", "ARCHIVED"],
  QUALIFIED: ["PROPOSAL_SENT", "NEGOTIATION", "CONFIRMED", "LOST", "ARCHIVED"],
  PROPOSAL_SENT: ["NEGOTIATION", "CONFIRMED", "LOST", "ARCHIVED"],
  NEGOTIATION: ["PROPOSAL_SENT", "CONFIRMED", "LOST", "ARCHIVED"],
  CONFIRMED: ["ARCHIVED"],
  LOST: ["NEW", "ARCHIVED"],
  ARCHIVED: [],
};

/** Statuses from which an enquiry can be converted into a lead. */
export const CONVERTIBLE: readonly EnquiryStatus[] = ["NEW", "CONTACTED", "QUALIFIED"];

/** The website's enquiry status that mirrors a lead stage, so the legacy /admin view stays accurate. */
export const LEAD_TO_ENQUIRY: Readonly<Record<LeadStage, EnquiryStatus>> = {
  NEW: "QUALIFIED",
  CONTACTED: "QUALIFIED",
  QUALIFIED: "QUALIFIED",
  PROPOSAL: "PROPOSAL_SENT",
  NEGOTIATION: "NEGOTIATION",
  WON: "CONFIRMED",
  LOST: "LOST",
};

/** The same reference format as the website's public form (`LPE-<year>-<10 hex>`). */
export const REFERENCE_PATTERN = /^LPE-\d{4}-[0-9A-F]{10}$/;

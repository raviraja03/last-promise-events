/**
 * Managed-event operations rules (Phase 6, D24). Pure. The migration's CHECK constraints enforce the
 * same value sets.
 */
import { invalidFields, invalidTransition } from "../../common/http/index.js";

export const PROJECT_STATUSES = ["PLANNING", "CONFIRMED", "IN_PROGRESS", "COMPLETED", "CANCELLED"] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

/** Forward only; any status that is not final can be cancelled (with a reason). */
export const PROJECT_TRANSITIONS: Readonly<Record<ProjectStatus, readonly ProjectStatus[]>> = {
  PLANNING: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["IN_PROGRESS", "CANCELLED"],
  IN_PROGRESS: ["COMPLETED", "CANCELLED"],
  COMPLETED: [],
  CANCELLED: [],
};

export const TASK_PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"] as const;
export const TASK_STATUSES = ["TODO", "IN_PROGRESS", "BLOCKED", "DONE", "CANCELLED"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export const RUN_SHEET_KINDS = ["MILESTONE", "CUE"] as const;
export const EXPENSE_STATUSES = ["RECORDED", "VOID"] as const;
export const INCIDENT_CATEGORIES = [
  "SAFETY",
  "MEDICAL",
  "SECURITY",
  "VENDOR",
  "GUEST",
  "EQUIPMENT",
  "WEATHER",
  "OTHER",
] as const;
export const INCIDENT_SEVERITIES = ["LOW", "MEDIUM", "HIGH", "CRITICAL"] as const;
export const INCIDENT_STATUSES = ["OPEN", "INVESTIGATING", "RESOLVED", "CLOSED"] as const;
export type IncidentStatus = (typeof INCIDENT_STATUSES)[number];

export const INCIDENT_TRANSITIONS: Readonly<Record<IncidentStatus, readonly IncidentStatus[]>> = {
  OPEN: ["INVESTIGATING", "RESOLVED"],
  INVESTIGATING: ["RESOLVED"],
  RESOLVED: ["CLOSED", "INVESTIGATING"],
  CLOSED: [],
};

export function assertProjectMove(from: ProjectStatus, to: ProjectStatus, reason: string | null): void {
  if (!PROJECT_TRANSITIONS[from].includes(to)) throw invalidTransition(from, `moving to ${to}`);
  if (to === "CANCELLED" && !reason) throw invalidFields({ reason: "Say why the project was cancelled." });
}

export function assertIncidentMove(
  from: IncidentStatus,
  to: IncidentStatus,
  resolution: string | null,
): void {
  if (!INCIDENT_TRANSITIONS[from].includes(to)) throw invalidTransition(from, `moving to ${to}`);
  if (to === "RESOLVED" && !resolution) throw invalidFields({ resolution: "Describe how it was resolved." });
}

/** A time range must not run backwards. */
export function assertRange(
  field: string,
  startsAt: Date | null | undefined,
  endsAt: Date | null | undefined,
): void {
  if (startsAt && endsAt && endsAt < startsAt)
    throw invalidFields({ [field]: "The end must not be before the start." });
}

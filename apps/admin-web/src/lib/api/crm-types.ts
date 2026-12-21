/**
 * Shapes of the Phase 6 (D24) enquiry, CRM and operations responses from apps/api, plus display labels.
 * Plain data: shared by Server Components and Server Actions. apps/api is the authority for every rule;
 * the lists of statuses here only decide which choices a form offers.
 */

export type Person = { id: string; fullName: string | null } | null;
type BadgeTone = "neutral" | "accent" | "warning" | "danger" | "success";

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
export const PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"] as const;
export const SOURCES = [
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
export const STAFF_SOURCES = SOURCES.filter((source) => source !== "WEBSITE");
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
export const REQUIREMENT_STATUSES = ["OPEN", "CONFIRMED", "NOT_NEEDED"] as const;
export const INTERACTION_KINDS = ["CALL", "EMAIL", "MEETING", "WHATSAPP", "SITE_VISIT", "OTHER"] as const;
export const PROPOSAL_STATUSES = ["DRAFT", "SENT", "ACCEPTED", "REJECTED", "WITHDRAWN"] as const;
export type ProposalStatus = (typeof PROPOSAL_STATUSES)[number];

export const PROJECT_STATUSES = ["PLANNING", "CONFIRMED", "IN_PROGRESS", "COMPLETED", "CANCELLED"] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];
export const PROJECT_NEXT: Record<ProjectStatus, ProjectStatus[]> = {
  PLANNING: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["IN_PROGRESS", "CANCELLED"],
  IN_PROGRESS: ["COMPLETED", "CANCELLED"],
  COMPLETED: [],
  CANCELLED: [],
};
export const TASK_STATUSES = ["TODO", "IN_PROGRESS", "BLOCKED", "DONE", "CANCELLED"] as const;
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
export const INCIDENT_NEXT: Record<IncidentStatus, IncidentStatus[]> = {
  OPEN: ["INVESTIGATING", "RESOLVED"],
  INVESTIGATING: ["RESOLVED"],
  RESOLVED: ["CLOSED", "INVESTIGATING"],
  CLOSED: [],
};

/** "PROPOSAL_SENT" → "Proposal sent", "corporate-events" → "Corporate events". */
export function label(value: string | null | undefined): string {
  if (!value) return "—";
  const text = value.replace(/[_-]+/g, " ").toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export const options = (values: readonly string[], blank?: string) => [
  ...(blank === undefined ? [] : [{ value: "", label: blank }]),
  ...values.map((value) => ({ value, label: label(value) })),
];

export function toneOf(status: string): BadgeTone {
  switch (status) {
    case "WON":
    case "CONFIRMED":
    case "ACCEPTED":
    case "COMPLETED":
    case "DONE":
    case "RESOLVED":
    case "CLOSED":
      return "success";
    case "LOST":
    case "REJECTED":
    case "CANCELLED":
    case "CRITICAL":
    case "URGENT":
    case "BLOCKED":
      return "danger";
    case "HIGH":
    case "PROPOSAL_SENT":
    case "PROPOSAL":
    case "NEGOTIATION":
    case "SENT":
    case "IN_PROGRESS":
    case "INVESTIGATING":
    case "OPEN":
      return "warning";
    case "NEW":
    case "DRAFT":
    case "PLANNING":
    case "TODO":
      return "accent";
    default:
      return "neutral";
  }
}

/** A date-only value ("2026-12-31" or a midnight-UTC ISO string) shown as a calendar date. */
export function formatDay(value: string | null | undefined): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(value));
}

/** The yyyy-mm-dd part of a date-only value, for `<input type="date">`-style text fields. */
export const dayValue = (value: string | null | undefined) => (value ? value.slice(0, 10) : "");

export type AuditEntry = {
  id: string;
  occurredAt: string;
  actorStaffId: string | null;
  actorName: string | null;
  action: string;
  before: unknown;
  after: unknown;
  reason: string | null;
};

export type EnquirySummary = {
  id: string;
  reference: string;
  customerName: string;
  companyName: string | null;
  serviceCategory: string;
  eventType: string;
  eventDate: string | null;
  eventCity: string;
  expectedGuests: number | null;
  estimatedBudget: string | null;
  status: EnquiryStatus;
  priority: string;
  source: string;
  assignee: Person;
  leadId: string | null;
  createdAt: string;
  version: number;
};

export type EnquiryDetail = EnquirySummary & {
  customerEmail: string;
  customerPhone: string;
  preferredContactMethod: string;
  dateFlexible: boolean;
  eventLocation: string | null;
  venueStatus: string;
  eventDescription: string | null;
  legacyInternalNotes: string | null;
  sourceDetail: string | null;
  assignedAt: string | null;
  closedReason: string | null;
  createdBy: Person;
  allowedStatuses: EnquiryStatus[];
  convertible: boolean;
};

export type EnquiryDashboard = {
  byStatus: Record<string, number>;
  bySource: Record<string, number>;
  unassignedOpen: number;
  newThisWeek: number;
  urgentOpen: number;
  followUps: { open: number; overdue: number };
};

export type StaffOption = { id: string; fullName: string; email: string };

export type Customer = {
  id: string;
  kind: "INDIVIDUAL" | "COMPANY";
  fullName: string;
  companyName: string | null;
  email: string | null;
  phone: string | null;
  city: string | null;
  status: "ACTIVE" | "MERGED";
  mergedIntoId: string | null;
  owner: Person;
  createdAt: string;
  updatedAt: string;
  version: number;
  leadCount?: number;
};

export type CustomerDetail = Customer & {
  leads: {
    id: string;
    title: string;
    stage: LeadStage;
    eventDate: string | null;
    assignee: Person;
    createdAt: string;
  }[];
  otherLeadCount: number;
  interactions: {
    id: string;
    kind: string;
    direction: string;
    summary: string;
    occurredAt: string;
    leadId: string | null;
    staff: Person;
  }[];
};

export type LeadSummary = {
  id: string;
  title: string;
  stage: LeadStage;
  source: string;
  customer: { id: string; fullName?: string; companyName?: string | null };
  assignee: Person;
  eventDate: string | null;
  city: string | null;
  guestCount: number | null;
  budgetMinor: number | null;
  expectedCloseOn: string | null;
  enquiryId: string | null;
  updatedAt: string;
  version: number;
};

export type LeadDetail = LeadSummary & {
  sourceDetail: string | null;
  eventType: string | null;
  lostReason: string | null;
  wonAt: string | null;
  lostAt: string | null;
  createdBy: Person;
  createdAt: string;
  customer: {
    id: string;
    kind: string;
    fullName: string;
    companyName: string | null;
    email: string | null;
    phone: string | null;
    city: string | null;
    status: string;
    mergedIntoId: string | null;
  };
  requirements: {
    id: string;
    category: string;
    description: string;
    quantity: number | null;
    status: string;
  }[];
  stageHistory: {
    id: string;
    fromStage: string | null;
    toStage: string;
    reason: string | null;
    actor: Person;
    createdAt: string;
  }[];
  proposals:
    | {
        id: string;
        number: number;
        title: string;
        status: ProposalStatus;
        revision: number;
        totalMinor: number;
        validUntil: string | null;
      }[]
    | null;
};

export type LeadBoard = {
  closedWithinDays: number;
  columns: { stage: LeadStage; count: number; items: LeadSummary[] }[];
};

export type ProposalSummary = {
  id: string;
  number: number;
  title: string;
  status: ProposalStatus;
  revision: number;
  validUntil: string | null;
  totalMinor: number;
  currency: string;
  sentAt: string | null;
  lead: { id: string; title: string; stage: string };
  customer: { id: string; fullName: string };
  updatedAt: string;
};

export type ProposalItem = {
  id: string;
  description: string;
  quantity: number;
  unitPriceMinor: number;
  taxRateBp: number;
  subtotalMinor: number;
  taxMinor: number;
};

export type ProposalDetail = {
  id: string;
  number: number;
  title: string;
  status: ProposalStatus;
  revision: number;
  validUntil: string | null;
  introduction: string | null;
  terms: string | null;
  currency: string;
  subtotalMinor: number;
  taxMinor: number;
  totalMinor: number;
  sentAt: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  items: ProposalItem[];
  lead: { id: string; title: string; stage: LeadStage };
  customer: { id: string; fullName: string; companyName: string | null };
  revisions: {
    revision: number;
    subtotalMinor: number;
    taxMinor: number;
    totalMinor: number;
    sentAt: string;
    sentBy: Person;
  }[];
  createdBy: Person;
  version: number;
};

export type FollowUp = {
  id: string;
  subjectType: "enquiry" | "lead";
  subjectId: string;
  subjectLabel: string;
  title: string;
  notes: string | null;
  dueAt: string;
  assignee: Person;
  status: "OPEN" | "DONE" | "CANCELLED";
  overdue: boolean;
  outcome: string | null;
  completedAt: string | null;
  version: number;
};

export type Note = { id: string; body: string; author: Person; createdAt: string };

export type Attachment = {
  id: string;
  originalName: string;
  mimeType: string;
  byteSize: number;
  uploadedBy: Person;
  createdAt: string;
};

export type ProjectSummary = {
  id: string;
  name: string;
  status: ProjectStatus;
  startsAt: string | null;
  endsAt: string | null;
  venue: string | null;
  city: string | null;
  manager: Person;
  taskCount: number;
  incidentCount: number;
};

export type ProjectDetail = {
  id: string;
  name: string;
  status: ProjectStatus;
  startsAt: string | null;
  endsAt: string | null;
  venue: string | null;
  city: string | null;
  guestCount: number | null;
  summary: string | null;
  cancelledReason: string | null;
  completedAt: string | null;
  manager: Person;
  lead: { id: string; title?: string; customerName?: string; eventDate?: string | null };
  customerId: string;
  requirements: { category: string; description: string; quantity: number | null; status: string }[];
  team: { staff: { id: string; fullName: string | null }; role: string | null; addedAt: string }[];
  tasks: {
    id: string;
    title: string;
    description: string | null;
    assignee: Person;
    dueAt: string | null;
    priority: string;
    status: string;
    overdue: boolean;
    completedAt: string | null;
    version: number;
  }[];
  runSheet: {
    id: string;
    kind: "MILESTONE" | "CUE";
    startsAt: string;
    endsAt: string | null;
    title: string;
    location: string | null;
    owner: Person;
    notes: string | null;
    done: boolean;
  }[];
  budget: {
    lines: { id: string; category: string; description: string; estimateMinor: number }[];
    byCategory: { category: string; estimateMinor: number; spentMinor: number; varianceMinor: number }[];
    totals: { estimateMinor: number; spentMinor: number; varianceMinor: number };
  };
  expenses: {
    id: string;
    category: string;
    description: string;
    amountMinor: number;
    incurredOn: string;
    vendorName: string | null;
    invoiceRef: string | null;
    status: "RECORDED" | "VOID";
    voidReason: string | null;
    recordedBy: Person;
  }[];
  incidents: {
    id: string;
    title: string;
    description: string;
    category: string;
    severity: string;
    status: IncidentStatus;
    occurredAt: string;
    location: string | null;
    reportedBy: Person;
    assignee: Person;
    resolution: string | null;
    resolvedAt: string | null;
    version: number;
  }[];
  version: number;
};

export type OperationsDashboard = {
  byStatus: Record<string, number>;
  upcoming: {
    id: string;
    name: string;
    status: string;
    startsAt: string | null;
    venue: string | null;
    city: string | null;
  }[];
  overdueTasks: number;
  openIncidentsBySeverity: Record<string, number>;
  activeBudget: { estimateMinor: number; spentMinor: number };
};

export type Duplicates = { matches: (Customer & { matchedOn: string[] })[]; hiddenCount: number };

export type ActivityResponse = {
  audit: AuditEntry[];
  statusTrail?: {
    id: string;
    previousStatus: string | null;
    newStatus: string;
    changedBy: string | null;
    createdAt: string;
  }[];
};

const OPEN_STAGES: readonly LeadStage[] = ["NEW", "CONTACTED", "QUALIFIED", "PROPOSAL", "NEGOTIATION"];

/** Stages a lead can be moved to (apps/api enforces the same rule): won is final, lost can reopen. */
export function nextStages(stage: LeadStage): LeadStage[] {
  if (stage === "WON") return [];
  if (stage === "LOST") return [...OPEN_STAGES];
  return LEAD_STAGES.filter((value) => value !== stage);
}

export const CUSTOMER_KINDS = ["INDIVIDUAL", "COMPANY"] as const;

export type StartableLead = {
  id: string;
  title: string;
  customerName: string;
  eventDate: string | null;
  city: string | null;
  wonAt: string | null;
};

export type TaskRow = {
  id: string;
  title: string;
  status: string;
  priority: string;
  dueAt: string | null;
  overdue: boolean;
  assignee: Person;
  project: { id: string; name: string; status?: string };
  version: number;
};

export type IncidentRow = {
  id: string;
  title: string;
  category: string;
  severity: string;
  status: IncidentStatus;
  occurredAt: string;
  location: string | null;
  project: { id: string; name: string };
  reportedBy: Person;
  assignee: Person;
  version: number;
};

export const TASK_PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"] as const;
export const RUN_SHEET_KINDS = ["MILESTONE", "CUE"] as const;

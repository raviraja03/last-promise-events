/**
 * Shapes returned by apps/api's reports routes (Phase 10, D28) and display helpers. Amounts are minor
 * units (paise); rates are shares in [0, 1] or null when there is nothing to divide by.
 */

export interface ReportRange {
  from: string;
  to: string;
  days: number;
  timezone: string;
}

export interface ReportAccess {
  events: boolean;
  finance: boolean;
  crm: boolean;
  operations: boolean;
  staffActivity: boolean;
  export: boolean;
}

export interface ReportAccessInfo {
  access: ReportAccess;
  exports: string[];
  events: { id: string; title: string; cityName: string; startsAt: string }[];
}

export interface StageFigure {
  stage: string;
  leads: number;
  leadsWithBudget: number;
  estimatedBudgetMinor: number;
}

export interface Dashboard {
  range: ReportRange;
  eventId: string | null;
  access: ReportAccess;
  bookings: {
    ordersCreated: number;
    ordersConfirmed: number;
    ticketsBooked: number;
    conversionRate: number | null;
    cancellations: number;
    trend: { day: string; created: number; confirmed: number; cancelled: number }[];
  };
  finance: {
    capturedMinor: number;
    capturedPayments: number;
    collectionRate: number | null;
    openReconciliationIssues: number | null;
    trend: { day: string; payments: number; capturedMinor: number }[];
  } | null;
  crm: {
    enquiries: number;
    newLeads: number;
    winRate: number | null;
    overdueFollowUps: number;
    pipeline: StageFigure[];
  } | null;
  operations: {
    tasksDue: number;
    tasksOverdue: number;
    completionRate: number | null;
    incidents: number;
    openIncidents: number;
    budgetMinor: number;
    expensesMinor: number;
  } | null;
}

export interface EventRow {
  eventId: string;
  title: string;
  cityName: string;
  status: string;
  startsAt: string;
  capacity: number;
  sold: number;
  held: number;
  available: number;
  sellThrough: number | null;
  ordersConfirmed: number;
  ticketsBooked: number;
  ordersCancelled: number;
  ordersCancelledAfterConfirmation: number;
  ordersExpired: number;
  ticketsIssued: number;
  ticketsCheckedIn: number;
  ticketsCancelled: number;
  attendanceRate: number | null;
  grossCapturedMinor: number | null;
}

export interface EventsReport {
  range: ReportRange;
  totals: {
    events: number;
    capacity: number;
    sold: number;
    held: number;
    sellThrough: number | null;
    ticketsIssued: number;
    ticketsCheckedIn: number;
    ticketsCancelled: number;
    attendanceRate: number | null;
  };
  items: EventRow[];
  totalItems: number;
  financeVisible: boolean;
}

export interface BookingsReport {
  range: ReportRange;
  eventId: string | null;
  created: { orders: number; tickets: number };
  conversion: { created: number; reachedConfirmation: number; rate: number | null };
  byStatus: { status: string; orders: number; tickets: number }[];
  byChannel: {
    channel: string;
    orders: number;
    reachedConfirmation: number;
    conversionRate: number | null;
  }[];
  confirmed: { orders: number; tickets: number; cancelledSince: number };
  cancellations: { orders: number; tickets: number; afterConfirmation: number };
  trend: { day: string; created: number; confirmed: number; cancelled: number }[];
}

export interface FinanceReport {
  range: ReportRange;
  eventId: string | null;
  currency: string;
  gross: { capturedPayments: number; capturedMinor: number };
  collection: {
    paymentsStarted: number;
    startedMinor: number;
    paymentsCaptured: number;
    capturedMinor: number;
    rate: number | null;
  };
  bookingAmounts: {
    ordersConfirmed: number;
    freeOrders: number;
    subtotalMinor: number;
    bookingFeeMinor: number;
    taxMinor: number;
    totalMinor: number;
    provisionalOrders: number;
    cancelledSince: number;
    taxNote: string;
  };
  settlementCheck: {
    capturedOnConfirmedOrdersMinor: number;
    capturedOnConfirmedOrders: number;
    capturedOnOtherOrders: { orderStatus: string; payments: number; capturedMinor: number }[];
    settlements: string;
  };
  reconciliation:
    { kind: string; opened: number; resolved: number; openNow: number; openAmountMinor: number }[] | null;
  notRecorded: { refunds: string; gatewayFees: string; netRevenue: string };
  trend: { day: string; payments: number; capturedMinor: number }[];
}

export interface FollowUpFigures {
  due: number;
  doneOnTime: number;
  doneLate: number;
  overdue: number;
  upcoming: number;
  cancelled: number;
  onTimeRate: number | null;
}

export interface CrmReport {
  range: ReportRange;
  enquiries: {
    total: number;
    convertedToLead: number;
    conversionRate: number | null;
    bySource: { source: string; enquiries: number; convertedToLead: number }[];
  };
  leads: {
    total: number;
    unassigned: number;
    won: number;
    lost: number;
    open: number;
    winRate: number | null;
    byStage: { stage: string; leads: number }[];
    bySource: { source: string; leads: number; won: number; lost: number; winRate: number | null }[];
  };
  pipeline: { note: string; stages: StageFigure[] };
  followUps: FollowUpFigures;
  executives: {
    staffId: string;
    name: string;
    leads: number;
    won: number;
    lost: number;
    winRate: number | null;
    followUps: FollowUpFigures;
  }[];
}

export interface OperationsReport {
  range: ReportRange;
  tasks: {
    due: number;
    done: number;
    doneOnTime: number;
    doneLate: number;
    overdue: number;
    upcoming: number;
    blocked: number;
    cancelled: number;
    completionRate: number | null;
    onTimeRate: number | null;
    note: string;
  };
  budgets: {
    projects: number;
    budgetMinor: number;
    expensesMinor: number;
    usedShare: number | null;
    overBudget: number;
    note: string;
    items: {
      projectId: string;
      name: string;
      status: string;
      startsAt: string | null;
      budgetMinor: number;
      expensesMinor: number;
      expenseCount: number;
      usedShare: number | null;
    }[];
    truncated: boolean;
  };
  expenses: {
    totalMinor: number;
    count: number;
    byCategory: { category: string; expenses: number; amountMinor: number }[];
    note: string;
  };
  incidents: {
    total: number;
    bySeverity: {
      severity: string;
      incidents: number;
      byStatus: { status: string; incidents: number }[];
      meanHoursToResolve: number | null;
      openNow: number;
    }[];
  };
  staffActivity: {
    staff: { staffId: string; name: string; actions: number; lastAt: string }[];
    topActions: { action: string; count: number }[];
  } | null;
}

export const EXPORT_LABELS: Record<string, string> = {
  events: "Event performance",
  bookings: "Bookings",
  payments: "Payments",
  tickets: "Tickets",
  leads: "Leads",
  "follow-ups": "Follow-ups",
  tasks: "Project tasks",
  expenses: "Project expenses",
  incidents: "Incidents",
  "staff-activity": "Staff activity",
};

const rupeeFormat = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});
const countFormat = new Intl.NumberFormat("en-IN");

export const formatRupees = (minor: number) => rupeeFormat.format(minor / 100);
export const formatCount = (value: number) => countFormat.format(value);
export const formatRate = (share: number | null) => (share === null ? "n/a" : `${(share * 100).toFixed(1)}%`);

/** Today's date in India Standard Time (UTC+05:30), as YYYY-MM-DD. */
export function istToday(now = new Date()): string {
  return new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}

/** "2026-11-05" as "5 Nov". */
export function formatDay(day: string): string {
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }).format(
    new Date(`${day}T00:00:00Z`),
  );
}

/** Reads the shared range filters (from, to, eventId) from search params, keeping only well-formed values. */
export function rangeParams(text: (key: string) => string): Record<string, string> {
  const day = /^\d{4}-\d{2}-\d{2}$/;
  const uuid = /^[0-9a-f-]{36}$/i;
  const from = text("from");
  const to = text("to");
  const eventId = text("eventId");
  return {
    ...(day.test(from) ? { from } : {}),
    ...(day.test(to) ? { to } : {}),
    ...(uuid.test(eventId) ? { eventId } : {}),
  };
}

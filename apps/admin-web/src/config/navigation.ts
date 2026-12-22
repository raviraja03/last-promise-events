/**
 * Admin navigation: the single source for the sidebar, breadcrumbs and section routes.
 *
 * Every item names the permission that reveals it (ADR-007 key format `<module>.<resource?>.<action>`,
 * PRD action superset). Navigation is deny-by-default: an item is shown only when the session holds its
 * permission (`filterNavigation`). Sessions carry the user's effective permissions from apps/api (Phase 4);
 * keys for sections not built yet are registered in `apps/api/src/modules/rbac/permission-registry.ts` when
 * their module ships, so until then only Super Admin (all permissions by flag) sees those sections.
 * Hiding a link is UX only; apps/api enforces every action (ADR-002 §4).
 *
 * `phase` is the Release 1 phase that delivers the section (`docs/architecture/RELEASE_1_EXECUTION_PLAN.md`).
 */

export type NavIcon =
  | "dashboard"
  | "calendar"
  | "catalogue"
  | "inbox"
  | "crm"
  | "bookings"
  | "payments"
  | "tickets"
  | "checkin"
  | "customers"
  | "access"
  | "cms"
  | "notifications"
  | "support"
  | "reports"
  | "settings";

export type NavItem = {
  label: string;
  href: string;
  permission: string;
  description: string;
};

export type NavGroup = {
  id: string;
  label: string;
  icon: NavIcon;
  phase: number;
  items: NavItem[];
};

export const navigation: readonly NavGroup[] = [
  {
    id: "dashboard",
    label: "Dashboard",
    icon: "dashboard",
    phase: 10,
    items: [
      {
        label: "Overview",
        href: "/",
        permission: "reports.read",
        description: "KPI cards, booking and revenue charts, the sales pipeline and operations summaries.",
      },
    ],
  },
  {
    id: "events",
    label: "Event Management",
    icon: "calendar",
    phase: 5,
    items: [
      {
        label: "Events",
        href: "/events",
        permission: "events.read",
        description:
          "Create, schedule, price and publish events. Schedules and media are edited on each event.",
      },
      {
        label: "Operations",
        href: "/operations",
        permission: "operations.read",
        description: "Managed-event projects: team, run sheet, schedule, budget and expenses.",
      },
      {
        label: "Tasks",
        href: "/operations/tasks",
        permission: "operations.read",
        description: "Project tasks across your events, with what is overdue.",
      },
      {
        label: "Incidents",
        href: "/operations/incidents",
        permission: "operations.read",
        description: "Incidents reported on projects, by severity and status.",
      },
    ],
  },
  {
    id: "catalogue",
    label: "Catalogue",
    icon: "catalogue",
    phase: 5,
    items: [
      {
        label: "Cities and venues",
        href: "/catalogue/venues",
        permission: "catalogue.manage",
        description: "Cities, venues and their locations.",
      },
      {
        label: "Categories and tags",
        href: "/catalogue/taxonomy",
        permission: "catalogue.manage",
        description: "Categories, subcategories and tags.",
      },
      {
        label: "Media library",
        href: "/media",
        permission: "media.upload",
        description: "Uploaded images for events, banners and pages.",
      },
    ],
  },
  {
    id: "enquiries",
    label: "Enquiries",
    icon: "inbox",
    phase: 6,
    items: [
      {
        label: "All enquiries",
        href: "/enquiries",
        permission: "enquiries.read",
        description: "Website and staff-taken enquiries: triage, assignment, follow-ups and conversion.",
      },
    ],
  },
  {
    id: "crm",
    label: "CRM",
    icon: "crm",
    phase: 6,
    items: [
      {
        label: "Leads",
        href: "/crm/leads",
        permission: "leads.read",
        description: "The lead pipeline board, assignment and requirements.",
      },
      {
        label: "Proposals",
        href: "/crm/proposals",
        permission: "proposals.read",
        description: "Quotes, revisions and the customer's answer.",
      },
      {
        label: "Follow-up calendar",
        href: "/crm/follow-ups",
        permission: "crm.tasks.manage",
        description: "Follow-ups due on enquiries and leads.",
      },
    ],
  },
  {
    id: "bookings",
    label: "Bookings",
    icon: "bookings",
    phase: 7,
    items: [
      {
        label: "Orders",
        href: "/bookings",
        permission: "bookings.read",
        description: "Ticket bookings, seat holds and their status; book on a buyer's behalf.",
      },
    ],
  },
  {
    id: "payments",
    label: "Payments",
    icon: "payments",
    phase: 7,
    items: [
      {
        label: "Transactions",
        href: "/payments",
        permission: "payments.read",
        description: "Gateway orders, payment attempts and their status.",
      },
      {
        label: "Reconciliation",
        href: "/payments/reconciliation",
        permission: "payments.read",
        description: "Issues between the gateway and our records, and the gateway event log.",
      },
      {
        label: "Refunds",
        href: "/payments/refunds",
        permission: "refunds.read",
        description: "Refund requests and approvals.",
      },
    ],
  },
  {
    id: "tickets",
    label: "Tickets",
    icon: "tickets",
    phase: 8,
    items: [
      {
        label: "Issued tickets",
        href: "/tickets",
        permission: "tickets.read",
        description:
          "One ticket per seat of a confirmed booking: status, check-in, cancellation and reissue.",
      },
    ],
  },
  {
    id: "check-in",
    label: "Check-in",
    icon: "checkin",
    phase: 8,
    items: [
      {
        label: "Gate scanner",
        href: "/check-in",
        permission: "checkin.scan",
        description: "Scan tickets with the phone camera or type the ticket number, for the events you work.",
      },
      {
        label: "Attendance",
        href: "/check-in/reports",
        permission: "checkin.read",
        description: "Attendance dashboards, check-in logs and event check-in reports.",
      },
    ],
  },
  {
    id: "customers",
    label: "Customers",
    icon: "customers",
    phase: 6,
    items: [
      {
        label: "Customers",
        href: "/customers",
        permission: "customers.read",
        description: "Customer profiles, duplicates and interaction history.",
      },
    ],
  },
  {
    id: "access",
    label: "Staff and Access",
    icon: "access",
    phase: 2,
    items: [
      {
        label: "Staff users",
        href: "/access/users",
        permission: "rbac.users.read",
        description: "Staff accounts, invitations and MFA status.",
      },
      {
        label: "Roles and permissions",
        href: "/access/roles",
        permission: "rbac.roles.read",
        description: "Roles, permission grants, scopes and overrides.",
      },
      {
        label: "Audit log",
        href: "/access/audit",
        permission: "audit.read",
        description: "Who did what, when, with before and after values.",
      },
    ],
  },
  {
    id: "cms",
    label: "CMS",
    icon: "cms",
    phase: 5,
    items: [
      {
        label: "Pages, policies and blog",
        href: "/cms/pages",
        permission: "cms.read",
        description: "Content pages, policies and blog posts with SEO settings.",
      },
      {
        label: "Banners",
        href: "/cms/banners",
        permission: "cms.read",
        description: "Home page banners and their display windows.",
      },
      {
        label: "FAQs",
        href: "/cms/faqs",
        permission: "cms.read",
        description: "Frequently asked questions, grouped by topic.",
      },
      {
        label: "Testimonials",
        href: "/cms/testimonials",
        permission: "cms.read",
        description: "Customer quotes, published only with recorded consent.",
      },
    ],
  },
  {
    id: "notifications",
    label: "Notifications",
    icon: "notifications",
    phase: 9,
    items: [
      {
        label: "Delivery log",
        href: "/notifications",
        permission: "notifications.logs.read",
        description:
          "Every e-mail, SMS and push message: status, attempts, failures, retries and monitoring.",
      },
      {
        label: "Templates",
        href: "/notifications/templates",
        permission: "notifications.templates.read",
        description:
          "Message templates per workflow and channel, with preview. Unready workflows stay locked.",
      },
    ],
  },
  {
    id: "support",
    label: "Support",
    icon: "support",
    phase: 9,
    items: [
      {
        label: "Inbox",
        href: "/support",
        permission: "support.tickets.read",
        description:
          "Customer support tickets: assignment, replies, internal notes, escalation and resolution.",
      },
      {
        label: "Record a request",
        href: "/support/new",
        permission: "support.tickets.create",
        description: "Log a request taken by phone, e-mail or in person.",
      },
    ],
  },
  {
    id: "reports",
    label: "Reports",
    icon: "reports",
    phase: 10,
    items: [
      {
        label: "Events",
        href: "/reports/events",
        permission: "reports.read",
        description: "Capacity, ticket sales, attendance and cancellations per event.",
      },
      {
        label: "Bookings",
        href: "/reports/bookings",
        permission: "reports.read",
        description: "Bookings created and confirmed, status, channel, conversion and trends.",
      },
      {
        label: "Finance",
        href: "/reports/finance",
        permission: "payments.read",
        description: "Captured payments, collection, recorded tax and reconciliation (recorded facts only).",
      },
      {
        label: "CRM",
        href: "/reports/crm",
        permission: "reports.read",
        description: "Enquiry sources, lead conversion, pipeline, follow-ups and sales executives.",
      },
      {
        label: "Operations",
        href: "/reports/operations",
        permission: "reports.read",
        description: "Task completion, budgets and expenses, incidents and staff activity.",
      },
      {
        label: "Exports",
        href: "/reports/exports",
        permission: "reports.export",
        description: "Audited CSV downloads without customer contact details.",
      },
    ],
  },
  {
    id: "settings",
    label: "Settings",
    icon: "settings",
    phase: 10,
    items: [
      {
        label: "System settings",
        href: "/settings",
        permission: "settings.read",
        description: "Feature flags, fees and system configuration.",
      },
    ],
  },
];

/** Every permission key referenced by the navigation. */
export function navigationPermissions(groups: readonly NavGroup[] = navigation): string[] {
  return [...new Set(groups.flatMap((group) => group.items.map((item) => item.permission)))];
}

/**
 * Deny by default: keeps only items whose permission is granted, and drops groups left empty. A Super Admin
 * (`all: true`) sees every item, as the API allows them everything (ADR-007).
 */
export function filterNavigation(
  groups: readonly NavGroup[],
  granted: Iterable<string>,
  options: { all?: boolean } = {},
): NavGroup[] {
  const allowed = new Set(granted);
  return groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => options.all === true || allowed.has(item.permission)),
    }))
    .filter((group) => group.items.length > 0);
}

export type NavMatch = { group: NavGroup; item: NavItem };

/** Exact match of a pathname (no trailing slash) to a navigation item. */
export function findNavItem(pathname: string, groups: readonly NavGroup[] = navigation): NavMatch | null {
  const normalised = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  for (const group of groups) {
    const item = group.items.find((candidate) => candidate.href === normalised);
    if (item) return { group, item };
  }
  return null;
}

export type Breadcrumb = { label: string; href?: string };

/** Dashboard › Group › Item. The last crumb has no link (it is the current page). */
export function breadcrumbsFor(pathname: string, groups: readonly NavGroup[] = navigation): Breadcrumb[] {
  // A page below a listed section (e.g. /events/123) shows its section, linked, as the last crumb.
  const exact = findNavItem(pathname, groups);
  const ancestor = exact ? null : activeHrefFor(pathname, groups);
  const match = exact ?? (ancestor && ancestor !== "/" ? findNavItem(ancestor, groups) : null);
  if (!match || match.item.href === "/") return [{ label: "Dashboard" }];
  const crumbs: Breadcrumb[] = [{ label: "Dashboard", href: "/" }, { label: match.group.label }];
  if (!exact) crumbs.push({ label: match.item.label, href: match.item.href });
  else if (match.group.items.length > 1 || match.item.label !== match.group.label) {
    crumbs.push({ label: match.item.label });
  }
  return crumbs;
}

/** True when `href` is the page itself or an ancestor of it ("/" only matches itself). */
export function isActivePath(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * The single sidebar link to highlight: the most specific matching href, so `/payments/refunds` marks
 * "Refunds", not its ancestor "Transactions" (`/payments`). Deeper pages (e.g. `/events/123`) highlight
 * their nearest listed ancestor.
 */
export function activeHrefFor(pathname: string, groups: readonly NavGroup[] = navigation): string | null {
  let best: string | null = null;
  for (const group of groups) {
    for (const { href } of group.items) {
      if (isActivePath(pathname, href) && (best === null || href.length > best.length)) best = href;
    }
  }
  return best;
}

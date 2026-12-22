/**
 * The code-owned permission registry (ADR-007 §1), synced to the `permissions` table by `seed:rbac`.
 *
 * It lists ONLY the permissions that an implemented endpoint enforces. Keys for modules not built yet
 * (bookings, payments, …) are registered by the phase that builds them, so nothing can be granted
 * before it exists. Keys are never renamed or reused: deprecate them instead.
 * Phase 4 (D22.6): rbac.* and audit.read. Phase 5 (D23): events.*, tickets.manage, catalogue.manage,
 * media.upload and cms.*, as named in the API plan §3.5 and the founder's Phase 5 brief.
 * Phase 6 (D24): enquiries.*, leads.*, customers.*, crm.tasks.manage, proposals.* and operations.*,
 * with ASSIGNED_LEAD and OWNED_RECORD scopes so a sales executive sees only their own records.
 * Phase 7 (D25): bookings.* (by event: GLOBAL, CITY, EVENT) and payments.* (GLOBAL only, for finance).
 * Phase 8 (D26): tickets.read, tickets.qr.view, tickets.cancel and checkin.* (by event), so gate staff
 * can be limited to the events they work.
 * Phase 9 (D27): notifications.* (GLOBAL: templates, delivery logs, retries) and support.tickets.*
 * (GLOBAL, ASSIGNED_LEAD = assigned to me, OWNED_RECORD = raised by me).
 * Phase 10 (D28): reports.read (dashboards; by event: GLOBAL, CITY, EVENT; CRM and operations
 * reports need GLOBAL, finance also needs payments.read, staff activity also needs audit.read) and
 * reports.export (CSV downloads, high risk, audited, no customer contact details).
 * The default grants per role are NOT here: they await founder approval (D9; see
 * docs/architecture/RBAC_DRAFT_ROLE_MATRIX.md).
 */

export type RiskLevel = "normal" | "high" | "critical";

export interface PermissionDefinition {
  readonly key: string;
  readonly module: string;
  readonly resource: string | null;
  readonly action: string;
  readonly riskLevel: RiskLevel;
  readonly description: string;
  /** Scope types that make sense for this permission (the grant editor offers only these). */
  readonly scopes: readonly ("GLOBAL" | "DEPARTMENT" | "CITY" | "EVENT" | "ASSIGNED_LEAD" | "OWNED_RECORD")[];
}

function define(
  key: string,
  riskLevel: RiskLevel,
  description: string,
  scopes: PermissionDefinition["scopes"] = ["GLOBAL"],
): PermissionDefinition {
  const parts = key.split(".");
  const [module, resource, action] = parts.length === 3 ? parts : [parts[0], null, parts[1]];
  return {
    key,
    module: module!,
    resource: resource ?? null,
    action: action!,
    riskLevel,
    description,
    scopes,
  };
}

export const PERMISSIONS: readonly PermissionDefinition[] = [
  define(
    "rbac.users.read",
    "normal",
    "View staff accounts, their roles, scopes, sessions and effective permissions.",
    ["GLOBAL", "DEPARTMENT"],
  ),
  define("rbac.users.invite", "high", "Invite staff members and resend invitations."),
  define(
    "rbac.users.manage",
    "high",
    "Edit staff profiles and departments; suspend, reactivate and deactivate staff.",
    ["GLOBAL", "DEPARTMENT"],
  ),
  define(
    "rbac.users.mfa_reset",
    "critical",
    "Reset another staff member's MFA. Super Admin only (ADR-006 §5).",
  ),
  define("rbac.sessions.revoke", "high", "Force another staff member to sign out (revoke their sessions)."),
  define("rbac.roles.read", "normal", "View roles, their grants and the permission registry."),
  define(
    "rbac.roles.manage",
    "critical",
    "Create, edit and archive roles, and change their permission grants.",
  ),
  define("rbac.roles.assign", "critical", "Assign roles to staff and revoke them."),
  define("rbac.overrides.manage", "critical", "Grant or deny individual permissions to a staff member."),
  define("rbac.scopes.manage", "high", "Assign and revoke staff access scopes (department, city, event)."),
  define("rbac.departments.manage", "normal", "Create staff departments."),
  define("audit.read", "high", "Read the admin audit log."),

  // Phase 5: event catalogue (events inherit their city, so a CITY grant covers the city's events).
  define(
    "events.read",
    "normal",
    "View catalogue events in any state, with schedules, media, ticket types, status and audit history.",
    ["GLOBAL", "CITY", "EVENT"],
  ),
  define("events.create", "normal", "Create and duplicate catalogue events (as drafts).", ["GLOBAL", "CITY"]),
  define(
    "events.update",
    "normal",
    "Edit event details, venue, schedule, media, tags and SEO; submit for review or withdraw a submission.",
    ["GLOBAL", "CITY", "EVENT"],
  ),
  define("events.publish", "high", "Publish and unpublish events, and return events under review to draft.", [
    "GLOBAL",
    "CITY",
    "EVENT",
  ]),
  define("events.archive", "high", "Archive draft or unpublished events (permanent).", [
    "GLOBAL",
    "CITY",
    "EVENT",
  ]),
  define(
    "tickets.manage",
    "high",
    "Configure ticket types: kinds, prices, quantities, order limits and sales windows.",
    ["GLOBAL", "CITY", "EVENT"],
  ),
  define("catalogue.manage", "normal", "Manage cities, event categories and subcategories, tags and venues."),
  define("media.upload", "normal", "Upload images to the media library and edit their alt text."),

  // Phase 5: CMS (ADM-12).
  define(
    "cms.read",
    "normal",
    "View CMS pages, policies, blog posts, banners, FAQs and testimonials in any state.",
  ),
  define("cms.manage", "normal", "Create, edit and archive CMS content."),
  define("cms.publish", "high", "Publish and unpublish CMS content."),
  // Phase 6: enquiries (the website's event_enquiries are the intake). ASSIGNED_LEAD = assigned to me.
  define(
    "enquiries.read",
    "normal",
    "View enquiries, their triage data, follow-ups, notes, files and activity.",
    ["GLOBAL", "ASSIGNED_LEAD"],
  ),
  define(
    "enquiries.manage",
    "normal",
    "Record enquiries taken by phone or in person; change status, priority and source; add notes, files and follow-ups; convert to a lead.",
    ["GLOBAL", "ASSIGNED_LEAD"],
  ),
  define("enquiries.assign", "normal", "Assign enquiries to staff and take assignments away."),

  // Phase 6: CRM. ASSIGNED_LEAD = the lead is assigned to me; OWNED_RECORD = I created it (customers: I own it).
  define("leads.read", "normal", "View leads, the pipeline, requirements and lead activity.", [
    "GLOBAL",
    "ASSIGNED_LEAD",
    "OWNED_RECORD",
  ]),
  define("leads.create", "normal", "Create leads, directly or by converting an enquiry."),
  define(
    "leads.update",
    "normal",
    "Edit leads, move them through the pipeline, mark them won or lost, and record requirements, notes and files.",
    ["GLOBAL", "ASSIGNED_LEAD", "OWNED_RECORD"],
  ),
  define("leads.assign", "normal", "Assign leads to staff and take assignments away."),
  define(
    "customers.read",
    "high",
    "View customer profiles (contact details), their leads and interaction history.",
    ["GLOBAL", "ASSIGNED_LEAD", "OWNED_RECORD"],
  ),
  define(
    "customers.manage",
    "high",
    "Create and edit customer profiles, log interactions and merge duplicates.",
    ["GLOBAL", "ASSIGNED_LEAD", "OWNED_RECORD"],
  ),
  define(
    "crm.tasks.manage",
    "normal",
    "Use the follow-up calendar: schedule, reschedule, complete and cancel follow-ups (OWNED_RECORD: my own).",
    ["GLOBAL", "OWNED_RECORD"],
  ),
  define("proposals.read", "normal", "View proposals, their items and sent revisions.", [
    "GLOBAL",
    "ASSIGNED_LEAD",
    "OWNED_RECORD",
  ]),
  define("proposals.manage", "normal", "Draft and edit proposals, revise them and withdraw them.", [
    "GLOBAL",
    "ASSIGNED_LEAD",
    "OWNED_RECORD",
  ]),
  define(
    "proposals.send",
    "high",
    "Mark proposals sent (freezing a revision) and record the customer's acceptance or rejection.",
    ["GLOBAL", "ASSIGNED_LEAD", "OWNED_RECORD"],
  ),

  // Phase 6: managed-event operations. OWNED_RECORD = I manage the project or am on its team.
  define(
    "operations.read",
    "normal",
    "View event projects: team, tasks, run sheet, schedule, budget, expenses, incidents and activity.",
    ["GLOBAL", "OWNED_RECORD"],
  ),
  define(
    "operations.manage",
    "high",
    "Create projects from won leads and run them: team, tasks, run sheet, budget, expenses and incidents.",
    ["GLOBAL", "OWNED_RECORD"],
  ),
  define("operations.incidents.report", "normal", "Report incidents on an event project.", [
    "GLOBAL",
    "OWNED_RECORD",
  ]),
  // ─── Phase 7 (D25) ───────────────────────────────────────────────────────────────────────────────
  define(
    "bookings.read",
    "normal",
    "View ticket bookings for events in scope: buyer contact, tickets, holds and status history.",
    ["GLOBAL", "CITY", "EVENT"],
  ),
  define(
    "bookings.create",
    "normal",
    "Book tickets on a buyer's behalf for events in scope (the buyer still pays through the gateway).",
    ["GLOBAL", "CITY", "EVENT"],
  ),
  define(
    "bookings.manage",
    "high",
    "Cancel unpaid or free bookings, issue complimentary tickets and release expired holds for events in scope.",
    ["GLOBAL", "CITY", "EVENT"],
  ),
  define(
    "payments.read",
    "high",
    "View gateway payments, payment attempts, the webhook event log and reconciliation issues.",
    ["GLOBAL"],
  ),
  define(
    "payments.reconcile",
    "critical",
    "Run reconciliation against the gateway and resolve reconciliation issues.",
    ["GLOBAL"],
  ),
  // ─── Phase 8 (D26) ───────────────────────────────────────────────────────────────────────────────
  define(
    "tickets.read",
    "normal",
    "View issued tickets for events in scope: number, holder, type and status (not the QR code).",
    ["GLOBAL", "CITY", "EVENT"],
  ),
  define(
    "tickets.qr.view",
    "high",
    "Show a ticket's QR code, to hand it to the buyer. Anyone holding the code can enter the event.",
    ["GLOBAL", "CITY", "EVENT"],
  ),
  define(
    "tickets.cancel",
    "high",
    "Void a ticket (no refund, the seat stays sold) or reissue it with a new QR code, for events in scope.",
    ["GLOBAL", "CITY", "EVENT"],
  ),
  define(
    "checkin.scan",
    "normal",
    "Check tickets in at the gate (scan or ticket number) for events in scope.",
    ["GLOBAL", "CITY", "EVENT"],
  ),
  define("checkin.undo", "high", "Undo a check-in made by mistake, with a reason, for events in scope.", [
    "GLOBAL",
    "CITY",
    "EVENT",
  ]),
  define(
    "checkin.read",
    "normal",
    "View attendance dashboards, check-in logs and event check-in reports for events in scope.",
    ["GLOBAL", "CITY", "EVENT"],
  ),
  // ─── Phase 9 (D27) ───────────────────────────────────────────────────────────────────────────────
  define(
    "notifications.templates.read",
    "normal",
    "View notification templates, their variables and previews.",
  ),
  define(
    "notifications.templates.manage",
    "high",
    "Edit notification template text and switch templates on or off (locked workflows cannot be switched on).",
  ),
  define(
    "notifications.logs.read",
    "high",
    "View notification delivery logs, attempts and monitoring (addresses masked; message variables visible).",
  ),
  define("notifications.manage", "high", "Retry failed notifications and cancel queued ones."),
  define(
    "support.tickets.read",
    "normal",
    "View support tickets, their conversation, internal notes and communication history.",
    ["GLOBAL", "ASSIGNED_LEAD", "OWNED_RECORD"],
  ),
  define(
    "support.tickets.create",
    "normal",
    "Raise a support ticket on a customer's behalf (phone, e-mail or walk-in).",
  ),
  define(
    "support.tickets.reply",
    "normal",
    "Reply to the customer (sent by e-mail) and add internal notes on tickets in scope.",
    ["GLOBAL", "ASSIGNED_LEAD", "OWNED_RECORD"],
  ),
  define(
    "support.tickets.manage",
    "normal",
    "Assign tickets, change status and priority, resolve, close and reopen tickets in scope.",
    ["GLOBAL", "ASSIGNED_LEAD", "OWNED_RECORD"],
  ),
  define(
    "support.tickets.escalate",
    "normal",
    "Escalate a ticket in scope to another staff member, with a reason.",
    ["GLOBAL", "ASSIGNED_LEAD", "OWNED_RECORD"],
  ),
  define(
    "reports.read",
    "normal",
    "View the dashboard and reports. Event and booking figures follow the event scope; CRM and operations need GLOBAL; finance also needs payments.read.",
    ["GLOBAL", "CITY", "EVENT"],
  ),
  define(
    "reports.export",
    "high",
    "Download reports as CSV (audited). Never includes customer contact details. Needs reports.read for the same area.",
    ["GLOBAL", "CITY", "EVENT"],
  ),
];

const BY_KEY = new Map(PERMISSIONS.map((permission) => [permission.key, permission]));

export function getPermission(key: string): PermissionDefinition | undefined {
  return BY_KEY.get(key);
}

export function isRegisteredPermission(key: string): boolean {
  return BY_KEY.has(key);
}

export const PERMISSION_KEYS: readonly string[] = PERMISSIONS.map((permission) => permission.key);

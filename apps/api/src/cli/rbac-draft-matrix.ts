import type { ScopeType } from "../modules/rbac/index.js";

/**
 * DRAFT role × permission × scope matrix (D9 is open). NOT APPLIED by any seed or migration: until the
 * founder approves it, the nine non-Super-Admin templates have no grants and their holders can do
 * nothing. Applied only by `seed:rbac-draft-matrix --apply` with the approval recorded.
 *
 * Covers the permissions that exist today: staff, roles and audit (Phase 4); the event catalogue,
 * tickets configuration, media and CMS keys (Phase 5, D23); and the enquiries, CRM, proposals and
 * operations keys (Phase 6, D24); the bookings and payments keys (Phase 7, D25); and the tickets and
 * check-in keys (Phase 8, D26); the notifications and support keys (Phase 9, D27); and the reports keys
 * (Phase 10, D28). Phases 5 to 10 are proposed, not approved. Refund keys and any financial
 * limits are added with their modules and need their own approval; none are invented here.
 * Mirrors docs/architecture/RBAC_DRAFT_ROLE_MATRIX.md; a test keeps the two in step.
 */
export const DRAFT_MATRIX_STATUS = "DRAFT: awaiting founder approval (D9)";

export interface DraftGrant {
  readonly permissionKey: string;
  readonly scopeType: ScopeType;
}

export const DRAFT_ROLE_MATRIX: Readonly<Record<string, readonly DraftGrant[]>> = {
  admin: [
    { permissionKey: "rbac.users.read", scopeType: "GLOBAL" },
    { permissionKey: "rbac.users.invite", scopeType: "GLOBAL" },
    { permissionKey: "rbac.users.manage", scopeType: "GLOBAL" },
    { permissionKey: "rbac.sessions.revoke", scopeType: "GLOBAL" },
    { permissionKey: "rbac.roles.read", scopeType: "GLOBAL" },
    { permissionKey: "rbac.roles.assign", scopeType: "GLOBAL" },
    { permissionKey: "rbac.scopes.manage", scopeType: "GLOBAL" },
    { permissionKey: "rbac.departments.manage", scopeType: "GLOBAL" },
    { permissionKey: "audit.read", scopeType: "GLOBAL" },
    // Phase 5 (D23 proposal)
    { permissionKey: "events.read", scopeType: "GLOBAL" },
    { permissionKey: "events.create", scopeType: "GLOBAL" },
    { permissionKey: "events.update", scopeType: "GLOBAL" },
    { permissionKey: "events.publish", scopeType: "GLOBAL" },
    { permissionKey: "events.archive", scopeType: "GLOBAL" },
    { permissionKey: "tickets.manage", scopeType: "GLOBAL" },
    { permissionKey: "catalogue.manage", scopeType: "GLOBAL" },
    { permissionKey: "media.upload", scopeType: "GLOBAL" },
    { permissionKey: "cms.read", scopeType: "GLOBAL" },
    { permissionKey: "cms.manage", scopeType: "GLOBAL" },
    { permissionKey: "cms.publish", scopeType: "GLOBAL" },
    // Phase 6 (D24 proposal)
    { permissionKey: "enquiries.read", scopeType: "GLOBAL" },
    { permissionKey: "enquiries.manage", scopeType: "GLOBAL" },
    { permissionKey: "enquiries.assign", scopeType: "GLOBAL" },
    { permissionKey: "leads.read", scopeType: "GLOBAL" },
    { permissionKey: "leads.create", scopeType: "GLOBAL" },
    { permissionKey: "leads.update", scopeType: "GLOBAL" },
    { permissionKey: "leads.assign", scopeType: "GLOBAL" },
    { permissionKey: "customers.read", scopeType: "GLOBAL" },
    { permissionKey: "customers.manage", scopeType: "GLOBAL" },
    { permissionKey: "crm.tasks.manage", scopeType: "GLOBAL" },
    { permissionKey: "proposals.read", scopeType: "GLOBAL" },
    { permissionKey: "proposals.manage", scopeType: "GLOBAL" },
    { permissionKey: "proposals.send", scopeType: "GLOBAL" },
    { permissionKey: "operations.read", scopeType: "GLOBAL" },
    { permissionKey: "operations.manage", scopeType: "GLOBAL" },
    { permissionKey: "operations.incidents.report", scopeType: "GLOBAL" },
    // Phase 7 (D25 proposal)
    { permissionKey: "bookings.read", scopeType: "GLOBAL" },
    { permissionKey: "bookings.create", scopeType: "GLOBAL" },
    { permissionKey: "bookings.manage", scopeType: "GLOBAL" },
    { permissionKey: "payments.read", scopeType: "GLOBAL" },
    // Phase 8 (D26 proposal)
    { permissionKey: "tickets.read", scopeType: "GLOBAL" },
    { permissionKey: "tickets.qr.view", scopeType: "GLOBAL" },
    { permissionKey: "tickets.cancel", scopeType: "GLOBAL" },
    { permissionKey: "checkin.scan", scopeType: "GLOBAL" },
    { permissionKey: "checkin.undo", scopeType: "GLOBAL" },
    { permissionKey: "checkin.read", scopeType: "GLOBAL" },
    // Phase 9 (D27 proposal)
    { permissionKey: "notifications.templates.read", scopeType: "GLOBAL" },
    { permissionKey: "notifications.templates.manage", scopeType: "GLOBAL" },
    { permissionKey: "notifications.logs.read", scopeType: "GLOBAL" },
    { permissionKey: "notifications.manage", scopeType: "GLOBAL" },
    { permissionKey: "support.tickets.read", scopeType: "GLOBAL" },
    { permissionKey: "support.tickets.create", scopeType: "GLOBAL" },
    { permissionKey: "support.tickets.reply", scopeType: "GLOBAL" },
    { permissionKey: "support.tickets.manage", scopeType: "GLOBAL" },
    { permissionKey: "support.tickets.escalate", scopeType: "GLOBAL" },
    // Phase 10 (D28 proposal)
    { permissionKey: "reports.read", scopeType: "GLOBAL" },
    { permissionKey: "reports.export", scopeType: "GLOBAL" },
  ],
  event_manager: [
    { permissionKey: "rbac.users.read", scopeType: "DEPARTMENT" },
    // Phase 5 (D23 proposal)
    { permissionKey: "events.read", scopeType: "CITY" },
    { permissionKey: "events.create", scopeType: "CITY" },
    { permissionKey: "events.update", scopeType: "CITY" },
    { permissionKey: "events.publish", scopeType: "CITY" },
    { permissionKey: "tickets.manage", scopeType: "CITY" },
    { permissionKey: "media.upload", scopeType: "GLOBAL" },
    // Phase 6 (D24 proposal)
    { permissionKey: "operations.read", scopeType: "GLOBAL" },
    { permissionKey: "operations.manage", scopeType: "OWNED_RECORD" },
    { permissionKey: "operations.incidents.report", scopeType: "GLOBAL" },
    // Phase 7 (D25 proposal)
    { permissionKey: "bookings.read", scopeType: "CITY" },
    { permissionKey: "bookings.create", scopeType: "CITY" },
    { permissionKey: "bookings.manage", scopeType: "CITY" },
    // Phase 8 (D26 proposal)
    { permissionKey: "tickets.read", scopeType: "CITY" },
    { permissionKey: "tickets.qr.view", scopeType: "CITY" },
    { permissionKey: "tickets.cancel", scopeType: "CITY" },
    { permissionKey: "checkin.scan", scopeType: "CITY" },
    { permissionKey: "checkin.undo", scopeType: "CITY" },
    { permissionKey: "checkin.read", scopeType: "CITY" },
    // Phase 10 (D28 proposal)
    { permissionKey: "reports.read", scopeType: "CITY" },
    { permissionKey: "reports.export", scopeType: "CITY" },
  ],
  sales_manager: [
    { permissionKey: "rbac.users.read", scopeType: "DEPARTMENT" },
    // Phase 5 (D23 proposal)
    { permissionKey: "events.read", scopeType: "GLOBAL" },
    // Phase 6 (D24 proposal)
    { permissionKey: "enquiries.read", scopeType: "GLOBAL" },
    { permissionKey: "enquiries.manage", scopeType: "GLOBAL" },
    { permissionKey: "enquiries.assign", scopeType: "GLOBAL" },
    { permissionKey: "leads.read", scopeType: "GLOBAL" },
    { permissionKey: "leads.create", scopeType: "GLOBAL" },
    { permissionKey: "leads.update", scopeType: "GLOBAL" },
    { permissionKey: "leads.assign", scopeType: "GLOBAL" },
    { permissionKey: "customers.read", scopeType: "GLOBAL" },
    { permissionKey: "customers.manage", scopeType: "GLOBAL" },
    { permissionKey: "crm.tasks.manage", scopeType: "GLOBAL" },
    { permissionKey: "proposals.read", scopeType: "GLOBAL" },
    { permissionKey: "proposals.manage", scopeType: "GLOBAL" },
    { permissionKey: "proposals.send", scopeType: "GLOBAL" },
    { permissionKey: "operations.read", scopeType: "GLOBAL" },
    // Phase 7 (D25 proposal)
    { permissionKey: "bookings.read", scopeType: "GLOBAL" },
    { permissionKey: "bookings.create", scopeType: "GLOBAL" },
    // Phase 10 (D28 proposal)
    { permissionKey: "reports.read", scopeType: "GLOBAL" },
    { permissionKey: "reports.export", scopeType: "GLOBAL" },
  ],
  sales_executive: [
    // Phase 5 (D23 proposal)
    { permissionKey: "events.read", scopeType: "GLOBAL" },
    // Phase 6 (D24 proposal)
    { permissionKey: "enquiries.read", scopeType: "ASSIGNED_LEAD" },
    { permissionKey: "enquiries.manage", scopeType: "ASSIGNED_LEAD" },
    { permissionKey: "leads.read", scopeType: "ASSIGNED_LEAD" },
    { permissionKey: "leads.create", scopeType: "GLOBAL" },
    { permissionKey: "leads.update", scopeType: "ASSIGNED_LEAD" },
    { permissionKey: "customers.read", scopeType: "ASSIGNED_LEAD" },
    { permissionKey: "customers.manage", scopeType: "ASSIGNED_LEAD" },
    { permissionKey: "crm.tasks.manage", scopeType: "OWNED_RECORD" },
    { permissionKey: "proposals.read", scopeType: "ASSIGNED_LEAD" },
    { permissionKey: "proposals.manage", scopeType: "ASSIGNED_LEAD" },
    { permissionKey: "proposals.send", scopeType: "ASSIGNED_LEAD" },
  ],
  finance_manager: [
    { permissionKey: "rbac.users.read", scopeType: "DEPARTMENT" },
    // Phase 5 (D23 proposal)
    { permissionKey: "events.read", scopeType: "GLOBAL" },
    // Phase 6 (D24 proposal)
    { permissionKey: "proposals.read", scopeType: "GLOBAL" },
    { permissionKey: "operations.read", scopeType: "GLOBAL" },
    // Phase 7 (D25 proposal)
    { permissionKey: "bookings.read", scopeType: "GLOBAL" },
    { permissionKey: "payments.read", scopeType: "GLOBAL" },
    { permissionKey: "payments.reconcile", scopeType: "GLOBAL" },
    // Phase 10 (D28 proposal)
    { permissionKey: "reports.read", scopeType: "GLOBAL" },
    { permissionKey: "reports.export", scopeType: "GLOBAL" },
  ],
  marketing_manager: [
    { permissionKey: "rbac.users.read", scopeType: "DEPARTMENT" },
    // Phase 5 (D23 proposal)
    { permissionKey: "events.read", scopeType: "GLOBAL" },
    { permissionKey: "media.upload", scopeType: "GLOBAL" },
    { permissionKey: "cms.read", scopeType: "GLOBAL" },
    { permissionKey: "cms.manage", scopeType: "GLOBAL" },
    { permissionKey: "cms.publish", scopeType: "GLOBAL" },
    // Phase 9 (D27 proposal)
    { permissionKey: "notifications.templates.read", scopeType: "GLOBAL" },
    // Phase 10 (D28 proposal)
    { permissionKey: "reports.read", scopeType: "GLOBAL" },
  ],
  support_executive: [
    // Phase 5 (D23 proposal)
    { permissionKey: "events.read", scopeType: "GLOBAL" },
    { permissionKey: "cms.read", scopeType: "GLOBAL" },
    // Phase 6 (D24 proposal)
    { permissionKey: "enquiries.read", scopeType: "GLOBAL" },
    // Phase 7 (D25 proposal)
    { permissionKey: "bookings.read", scopeType: "GLOBAL" },
    // Phase 8 (D26 proposal)
    { permissionKey: "tickets.read", scopeType: "GLOBAL" },
    // Phase 9 (D27 proposal)
    { permissionKey: "notifications.templates.read", scopeType: "GLOBAL" },
    { permissionKey: "support.tickets.read", scopeType: "GLOBAL" },
    { permissionKey: "support.tickets.create", scopeType: "GLOBAL" },
    { permissionKey: "support.tickets.reply", scopeType: "ASSIGNED_LEAD" },
    { permissionKey: "support.tickets.reply", scopeType: "OWNED_RECORD" },
    { permissionKey: "support.tickets.manage", scopeType: "ASSIGNED_LEAD" },
    { permissionKey: "support.tickets.manage", scopeType: "OWNED_RECORD" },
    { permissionKey: "support.tickets.escalate", scopeType: "ASSIGNED_LEAD" },
    { permissionKey: "support.tickets.escalate", scopeType: "OWNED_RECORD" },
  ],
  check_in_staff: [
    // Phase 5 (D23 proposal)
    { permissionKey: "events.read", scopeType: "EVENT" },
    // Phase 7 (D25 proposal)
    { permissionKey: "bookings.read", scopeType: "EVENT" },
    // Phase 8 (D26 proposal)
    { permissionKey: "tickets.read", scopeType: "EVENT" },
    { permissionKey: "checkin.scan", scopeType: "EVENT" },
  ],
  viewer: [
    // Phase 5 (D23 proposal)
    { permissionKey: "events.read", scopeType: "GLOBAL" },
    { permissionKey: "cms.read", scopeType: "GLOBAL" },
  ],
};

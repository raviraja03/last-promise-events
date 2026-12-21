import type { ScopeType } from "../modules/rbac/index.js";

/**
 * DRAFT role × permission × scope matrix (D9 is open). NOT APPLIED by any seed or migration: until the
 * founder approves it, the nine non-Super-Admin templates have no grants and their holders can do
 * nothing. Applied only by `seed:rbac-draft-matrix --apply` with the approval recorded.
 *
 * Covers the permissions that exist today: staff, roles and audit (Phase 4), and the event catalogue,
 * tickets configuration, media and CMS keys (Phase 5, D23: proposed, not approved). Bookings, payments,
 * refunds, CRM and check-in keys and any financial limits are added with their modules and need their
 * own approval; none are invented here.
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
  ],
  sales_manager: [
    { permissionKey: "rbac.users.read", scopeType: "DEPARTMENT" },
    // Phase 5 (D23 proposal)
    { permissionKey: "events.read", scopeType: "GLOBAL" },
  ],
  sales_executive: [
    // Phase 5 (D23 proposal)
    { permissionKey: "events.read", scopeType: "GLOBAL" },
  ],
  finance_manager: [
    { permissionKey: "rbac.users.read", scopeType: "DEPARTMENT" },
    // Phase 5 (D23 proposal)
    { permissionKey: "events.read", scopeType: "GLOBAL" },
  ],
  marketing_manager: [
    { permissionKey: "rbac.users.read", scopeType: "DEPARTMENT" },
    // Phase 5 (D23 proposal)
    { permissionKey: "events.read", scopeType: "GLOBAL" },
    { permissionKey: "media.upload", scopeType: "GLOBAL" },
    { permissionKey: "cms.read", scopeType: "GLOBAL" },
    { permissionKey: "cms.manage", scopeType: "GLOBAL" },
    { permissionKey: "cms.publish", scopeType: "GLOBAL" },
  ],
  support_executive: [
    // Phase 5 (D23 proposal)
    { permissionKey: "events.read", scopeType: "GLOBAL" },
    { permissionKey: "cms.read", scopeType: "GLOBAL" },
  ],
  check_in_staff: [
    // Phase 5 (D23 proposal)
    { permissionKey: "events.read", scopeType: "EVENT" },
  ],
  viewer: [
    // Phase 5 (D23 proposal)
    { permissionKey: "events.read", scopeType: "GLOBAL" },
    { permissionKey: "cms.read", scopeType: "GLOBAL" },
  ],
};

import type { ScopeType } from "../modules/rbac/index.js";

/**
 * DRAFT role × permission × scope matrix (D9 is open). NOT APPLIED by any seed or migration: until the
 * founder approves it, the nine non-Super-Admin templates have no grants and their holders can do
 * nothing. Applied only by `seed:rbac-draft-matrix --apply` with the approval recorded.
 *
 * Covers only the permissions that exist today (staff, roles, audit). Domain permissions (events,
 * bookings, payments, refunds, CRM, check-in, …) and any financial limits are added with their modules
 * in later phases and need their own approval; none are invented here.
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
  ],
  event_manager: [{ permissionKey: "rbac.users.read", scopeType: "DEPARTMENT" }],
  sales_manager: [{ permissionKey: "rbac.users.read", scopeType: "DEPARTMENT" }],
  sales_executive: [],
  finance_manager: [{ permissionKey: "rbac.users.read", scopeType: "DEPARTMENT" }],
  marketing_manager: [{ permissionKey: "rbac.users.read", scopeType: "DEPARTMENT" }],
  support_executive: [],
  check_in_staff: [],
  viewer: [],
};

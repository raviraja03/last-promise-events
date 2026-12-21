/**
 * The code-owned permission registry (ADR-007 §1), synced to the `permissions` table by `seed:rbac`.
 *
 * It lists ONLY the permissions that an implemented endpoint enforces. Keys for modules not built yet
 * (events, bookings, payments, …) are registered by the phase that builds them, so nothing can be
 * granted before it exists. Keys are never renamed or reused: deprecate them instead.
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
  readonly scopes: readonly ("GLOBAL" | "DEPARTMENT" | "OWNED_RECORD")[];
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
];

const BY_KEY = new Map(PERMISSIONS.map((permission) => [permission.key, permission]));

export function getPermission(key: string): PermissionDefinition | undefined {
  return BY_KEY.get(key);
}

export function isRegisteredPermission(key: string): boolean {
  return BY_KEY.has(key);
}

export const PERMISSION_KEYS: readonly string[] = PERMISSIONS.map((permission) => permission.key);

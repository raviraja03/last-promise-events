/**
 * The code-owned permission registry (ADR-007 §1), synced to the `permissions` table by `seed:rbac`.
 *
 * It lists ONLY the permissions that an implemented endpoint enforces. Keys for modules not built yet
 * (bookings, payments, …) are registered by the phase that builds them, so nothing can be granted
 * before it exists. Keys are never renamed or reused: deprecate them instead.
 * Phase 4 (D22.6): rbac.* and audit.read. Phase 5 (D23): events.*, tickets.manage, catalogue.manage,
 * media.upload and cms.*, as named in the API plan §3.5 and the founder's Phase 5 brief.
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
  readonly scopes: readonly ("GLOBAL" | "DEPARTMENT" | "CITY" | "EVENT" | "OWNED_RECORD")[];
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
];

const BY_KEY = new Map(PERMISSIONS.map((permission) => [permission.key, permission]));

export function getPermission(key: string): PermissionDefinition | undefined {
  return BY_KEY.get(key);
}

export function isRegisteredPermission(key: string): boolean {
  return BY_KEY.has(key);
}

export const PERMISSION_KEYS: readonly string[] = PERMISSIONS.map((permission) => permission.key);

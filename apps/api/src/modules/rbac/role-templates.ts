/**
 * The ten editable role templates named in PRD §7, seeded by `seed:rbac`. Only the names come from the
 * PRD. The seed gives them NO permission grants: Super Admin works through its flag, every other
 * template is empty until the founder approves the default matrix (D9). Seeding never overwrites a
 * template an administrator has edited.
 */
export interface RoleTemplate {
  readonly key: string;
  readonly name: string;
  readonly description: string;
  readonly isSuperAdmin: boolean;
}

const pending = "Grants pending founder approval of the default role matrix (D9).";

export const ROLE_TEMPLATES: readonly RoleTemplate[] = [
  {
    key: "super_admin",
    name: "Super Admin",
    description: "Full access through the Super Admin flag (not a wildcard grant). MFA always required.",
    isSuperAdmin: true,
  },
  { key: "admin", name: "Admin", description: pending, isSuperAdmin: false },
  { key: "event_manager", name: "Event Manager", description: pending, isSuperAdmin: false },
  { key: "sales_manager", name: "Sales Manager", description: pending, isSuperAdmin: false },
  { key: "sales_executive", name: "Sales Executive", description: pending, isSuperAdmin: false },
  { key: "finance_manager", name: "Finance Manager", description: pending, isSuperAdmin: false },
  { key: "marketing_manager", name: "Marketing/Content Manager", description: pending, isSuperAdmin: false },
  { key: "support_executive", name: "Support Executive", description: pending, isSuperAdmin: false },
  { key: "check_in_staff", name: "Check-in Staff", description: pending, isSuperAdmin: false },
  { key: "viewer", name: "Viewer", description: pending, isSuperAdmin: false },
];

/** ADR-006 §5: MFA is mandatory for every account holding anything beyond the read-only Viewer role. */
export const MFA_EXEMPT_ROLE_KEYS: ReadonlySet<string> = new Set(["viewer"]);

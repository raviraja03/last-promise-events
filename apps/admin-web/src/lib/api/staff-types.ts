/** Response shapes of apps/api's staff, role and audit endpoints (Phase 4). Display only. */

export type StaffStatus = "INVITED" | "ACTIVE" | "SUSPENDED" | "DEACTIVATED";

export type Department = { id: string; key: string; name: string };

export type StaffSummary = {
  id: string;
  email: string;
  fullName: string;
  status: StaffStatus;
  department: Department | null;
  mfaEnabled: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  isSuperAdmin?: boolean;
};

export type StaffDetail = StaffSummary & {
  isSuperAdmin: boolean;
  mfaRequired: boolean;
  roles: {
    assignmentId: string;
    role: { id: string; key: string; name: string; isSuperAdmin: boolean };
    reason: string;
    effectiveFrom: string;
    effectiveTo: string | null;
  }[];
  overrides: {
    id: string;
    permissionKey: string;
    effect: "ALLOW" | "DENY";
    scopeType: string;
    ids: string[] | null;
    reason: string;
    expiresAt: string | null;
  }[];
  scopes: { id: string; scopeType: string; scopeId: string }[];
};

export type EffectivePermissions = {
  isSuperAdmin: boolean;
  active: boolean;
  permissions: {
    key: string;
    riskLevel: string;
    allowed: boolean;
    reason: string;
    sources: { kind: string; roleKey?: string; overrideId?: string; scopeType: string }[];
  }[];
};

export type StaffSessionRow = {
  id: string;
  createdAt: string;
  lastUsedAt: string;
  idleExpiresAt: string;
  absoluteExpiresAt: string;
  userAgent: string | null;
  current?: boolean;
};

export type RoleSummary = {
  id: string;
  key: string;
  name: string;
  description: string | null;
  isSystemTemplate: boolean;
  isSuperAdmin: boolean;
  status: "ACTIVE" | "ARCHIVED";
  grantCount: number;
  assignedStaffCount: number;
};

export type RoleDetail = Omit<RoleSummary, "grantCount" | "assignedStaffCount"> & {
  grants: { id: string; permissionKey: string; riskLevel: string; scopeType: string; ids: string[] | null }[];
};

export type PermissionDefinition = {
  key: string;
  module: string;
  riskLevel: "normal" | "high" | "critical";
  description: string;
  scopes: string[];
};

export type AuditEntry = {
  id: string;
  occurredAt: string;
  actorStaffId: string | null;
  actorRoleKeys: string[];
  action: string;
  targetType: string;
  targetId: string | null;
  permissionKey: string | null;
  outcome: "SUCCESS" | "DENIED" | "FAILURE";
  reason: string | null;
  requestId: string | null;
  before: unknown;
  after: unknown;
};

export type PageMeta = { page: number; pageSize: number; totalItems: number; totalPages: number };

export const STATUS_TONE: Record<StaffStatus, "success" | "accent" | "warning" | "danger"> = {
  ACTIVE: "success",
  INVITED: "accent",
  SUSPENDED: "warning",
  DEACTIVATED: "danger",
};

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  }).format(new Date(value));
}

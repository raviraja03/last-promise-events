/**
 * The RBAC evaluator (ADR-007 §2). Pure: no I/O, no clock reads, so the guard, the services, the
 * permission preview and the tests all get the same answer from the same inputs.
 *
 * Precedence:
 *   1. inactive account, or MFA required but not satisfied → DENY
 *   2. Super Admin → ALLOW (an explicit flag, never a wildcard grant)
 *   3. an explicit DENY override that matches (scope-matched) → DENY (explicit deny wins)
 *   4. no ALLOW grant for the key → DENY (deny by default)
 *   5. with a resource: ALLOW only if some grant's scope contains it (else OUT_OF_SCOPE);
 *      without one (list endpoints): ALLOW with the union of grant scopes as a query filter
 *
 * Scope semantics. A grant's scope is relative to the holder:
 *   GLOBAL         everything
 *   DEPARTMENT     resources in the holder's assigned departments
 *   CITY           resources in the holder's assigned cities (events inherit their city: CITY ⊇ EVENT)
 *   EVENT          the holder's assigned events
 *   ASSIGNED_LEAD  resources whose assignee is the holder
 *   OWNED_RECORD   resources whose owner is the holder
 * An optional constraint (`ids`) narrows an ALLOW grant to those IDs within the holder's assignments. A
 * DENY with `ids` denies exactly those IDs; without, the holder's assignments of that type.
 */

export const SCOPE_TYPES = [
  "GLOBAL",
  "DEPARTMENT",
  "CITY",
  "EVENT",
  "ASSIGNED_LEAD",
  "OWNED_RECORD",
] as const;
export type ScopeType = (typeof SCOPE_TYPES)[number];
export const ASSIGNABLE_SCOPE_TYPES = ["DEPARTMENT", "CITY", "EVENT"] as const;
export type AssignableScopeType = (typeof ASSIGNABLE_SCOPE_TYPES)[number];

export type GrantSource =
  | { readonly kind: "role"; readonly roleKey: string }
  | { readonly kind: "override"; readonly overrideId: string };

export interface Grant {
  readonly permissionKey: string;
  readonly scopeType: ScopeType;
  readonly ids?: readonly string[];
  readonly source: GrantSource;
}

export interface GrantSet {
  readonly staffId: string;
  readonly active: boolean;
  readonly mfaSatisfied: boolean;
  readonly isSuperAdmin: boolean;
  readonly roleKeys: readonly string[];
  readonly allows: readonly Grant[];
  readonly denies: readonly Grant[];
  readonly scopes: Readonly<Record<AssignableScopeType, readonly string[]>>;
}

/** What a protected resource is, for scope checks. Services fill in what applies. */
export interface ResourceRef {
  readonly departmentId?: string | null;
  readonly cityId?: string | null;
  readonly eventId?: string | null;
  readonly assigneeId?: string | null;
  readonly ownerId?: string | null;
}

/** The set of resources a grant (or a union of grants) covers, for list queries. */
export interface ScopeArea {
  readonly global: boolean;
  readonly departmentIds: readonly string[];
  readonly cityIds: readonly string[];
  readonly eventIds: readonly string[];
  readonly assignedToSelf: boolean;
  readonly ownedBySelf: boolean;
}

export interface ScopeFilter {
  readonly allow: ScopeArea;
  readonly deny: ScopeArea;
}

export type DecisionReason =
  "INACTIVE" | "MFA_REQUIRED" | "SUPER_ADMIN" | "EXPLICIT_DENY" | "NO_GRANT" | "OUT_OF_SCOPE" | "GRANTED";

export interface Decision {
  readonly allowed: boolean;
  readonly reason: DecisionReason;
  /** The grants that allowed (or the denies that refused) the decision, for audit and the preview. */
  readonly matched: readonly Grant[];
  /** Without a resource: the area the holder may act on. */
  readonly filter?: ScopeFilter;
}

const EMPTY_AREA: ScopeArea = {
  global: false,
  departmentIds: [],
  cityIds: [],
  eventIds: [],
  assignedToSelf: false,
  ownedBySelf: false,
};

const unique = (values: readonly string[]) => [...new Set(values)];

/** IDs of one assignable type that a grant covers. */
function grantIds(
  set: GrantSet,
  grant: Grant,
  type: AssignableScopeType,
  effect: "allow" | "deny",
): string[] {
  if (effect === "deny" && grant.ids) return [...grant.ids];
  const assigned = set.scopes[type];
  return grant.ids ? assigned.filter((id) => grant.ids!.includes(id)) : [...assigned];
}

export function areaOf(set: GrantSet, grants: readonly Grant[], effect: "allow" | "deny"): ScopeArea {
  const area = {
    ...EMPTY_AREA,
    departmentIds: [] as string[],
    cityIds: [] as string[],
    eventIds: [] as string[],
  };
  for (const grant of grants) {
    switch (grant.scopeType) {
      case "GLOBAL":
        area.global = true;
        break;
      case "DEPARTMENT":
        area.departmentIds.push(...grantIds(set, grant, "DEPARTMENT", effect));
        break;
      case "CITY":
        area.cityIds.push(...grantIds(set, grant, "CITY", effect));
        break;
      case "EVENT":
        area.eventIds.push(...grantIds(set, grant, "EVENT", effect));
        break;
      case "ASSIGNED_LEAD":
        area.assignedToSelf = true;
        break;
      case "OWNED_RECORD":
        area.ownedBySelf = true;
        break;
    }
  }
  return {
    ...area,
    departmentIds: unique(area.departmentIds),
    cityIds: unique(area.cityIds),
    eventIds: unique(area.eventIds),
  };
}

export function areaContains(area: ScopeArea, staffId: string, resource: ResourceRef): boolean {
  if (area.global) return true;
  if (resource.departmentId && area.departmentIds.includes(resource.departmentId)) return true;
  if (resource.cityId && area.cityIds.includes(resource.cityId)) return true;
  if (resource.eventId && area.eventIds.includes(resource.eventId)) return true;
  if (area.assignedToSelf && resource.assigneeId === staffId) return true;
  if (area.ownedBySelf && resource.ownerId === staffId) return true;
  return false;
}

export function evaluate(set: GrantSet, permissionKey: string, resource?: ResourceRef): Decision {
  if (!set.active) return { allowed: false, reason: "INACTIVE", matched: [] };
  if (!set.mfaSatisfied) return { allowed: false, reason: "MFA_REQUIRED", matched: [] };
  if (set.isSuperAdmin) {
    const all: ScopeArea = { ...EMPTY_AREA, global: true };
    return {
      allowed: true,
      reason: "SUPER_ADMIN",
      matched: [],
      ...(resource ? {} : { filter: { allow: all, deny: EMPTY_AREA } }),
    };
  }

  const denies = set.denies.filter((grant) => grant.permissionKey === permissionKey);
  const allows = set.allows.filter((grant) => grant.permissionKey === permissionKey);
  const denyArea = areaOf(set, denies, "deny");

  if (resource) {
    if (denies.length > 0 && areaContains(denyArea, set.staffId, resource)) {
      return { allowed: false, reason: "EXPLICIT_DENY", matched: denies };
    }
    if (allows.length === 0) return { allowed: false, reason: "NO_GRANT", matched: [] };
    const matched = allows.filter((grant) =>
      areaContains(areaOf(set, [grant], "allow"), set.staffId, resource),
    );
    return matched.length > 0
      ? { allowed: true, reason: "GRANTED", matched }
      : { allowed: false, reason: "OUT_OF_SCOPE", matched: [] };
  }

  if (denyArea.global) return { allowed: false, reason: "EXPLICIT_DENY", matched: denies };
  if (allows.length === 0) return { allowed: false, reason: "NO_GRANT", matched: [] };
  return {
    allowed: true,
    reason: "GRANTED",
    matched: allows,
    filter: { allow: areaOf(set, allows, "allow"), deny: denyArea },
  };
}

/** Keys the holder has at some scope and is not globally denied: what the guard and the UI use. */
export function effectivePermissionKeys(set: GrantSet, registry: readonly string[]): string[] {
  return registry.filter((key) => evaluate(set, key).allowed);
}

/** A grant someone wants to give (to a role or as an override). */
export interface GrantRequest {
  readonly permissionKey: string;
  readonly scopeType: ScopeType;
  readonly ids?: readonly string[];
}

/**
 * Delegation ceiling (ADR-007 §4): a non-Super-Admin can grant (or take away) a permission only at a
 * scope they hold it themselves. Their grant must be GLOBAL, or of the same scope type and at least as
 * wide: a relative grant (no ids) covers only relative requests; with ids, every requested ID must be
 * within the delegator's own allowed IDs.
 */
export function withinCeiling(delegator: GrantSet, request: GrantRequest): boolean {
  if (!delegator.active || !delegator.mfaSatisfied) return false;
  if (delegator.isSuperAdmin) return true;
  const globallyDenied = areaOf(
    delegator,
    delegator.denies.filter((grant) => grant.permissionKey === request.permissionKey),
    "deny",
  ).global;
  if (globallyDenied) return false;
  return delegator.allows
    .filter((grant) => grant.permissionKey === request.permissionKey)
    .some((grant) => {
      if (grant.scopeType === "GLOBAL") return true;
      if (grant.scopeType !== request.scopeType) return false;
      if (grant.scopeType === "ASSIGNED_LEAD" || grant.scopeType === "OWNED_RECORD") return true;
      if (!request.ids) return !grant.ids;
      const own = grantIds(delegator, grant, grant.scopeType as AssignableScopeType, "allow");
      return request.ids.every((id) => own.includes(id));
    });
}

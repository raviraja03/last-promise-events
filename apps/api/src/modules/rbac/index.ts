// Public API of the rbac module. Other modules import from here only (ADR-004).
export { AccessService } from "./access.service.js";
export { type AccountState, AuthzService, requiresMfa } from "./authz.service.js";
export {
  ASSIGNABLE_SCOPE_TYPES,
  type AssignableScopeType,
  type Decision,
  effectivePermissionKeys,
  evaluate,
  type Grant,
  type GrantRequest,
  type GrantSet,
  type ResourceRef,
  SCOPE_TYPES,
  type ScopeFilter,
  type ScopeType,
  withinCeiling,
} from "./evaluator.js";
export {
  getPermission,
  isRegisteredPermission,
  PERMISSION_KEYS,
  type PermissionDefinition,
  PERMISSIONS,
} from "./permission-registry.js";
export { PermissionGuard } from "./permission.guard.js";
export { RbacModule } from "./rbac.module.js";
export { syncRbacRegistry, type SyncSummary } from "./rbac.sync.js";
export { MFA_EXEMPT_ROLE_KEYS, ROLE_TEMPLATES, type RoleTemplate } from "./role-templates.js";
export { grantSchema, reasonSchema } from "./roles.controller.js";
// Kept for existing imports: the access decorators now live in common/auth.
export {
  assertPermissionKey,
  isPermissionKey,
  PERMISSION_KEY_PATTERN,
  REQUIRED_PERMISSIONS,
  RequirePermission,
} from "../../common/auth/index.js";

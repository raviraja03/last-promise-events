import { SetMetadata } from "@nestjs/common";

import { assertPermissionKey } from "./permission-key.js";

export const REQUIRED_PERMISSIONS = "lp:required-permissions";
export const ANY_OF_PERMISSIONS = "lp:any-of-permissions";

/**
 * The caller must hold EVERY listed permission (at some scope; resource scope is checked again in the
 * service). Key format is checked when the module loads; the architecture test checks every key is in
 * the rbac registry, so a typo fails the build, never silently at request time.
 */
export function RequirePermission(...keys: [string, ...string[]]) {
  for (const key of keys) assertPermissionKey(key);
  return SetMetadata(REQUIRED_PERMISSIONS, Object.freeze([...new Set(keys)]));
}

/**
 * The caller must hold AT LEAST ONE of the listed permissions. For read-only reference data that
 * several roles need (e.g. categories and venues: event editors and catalogue managers). Never use it
 * for a change: a change names the one permission that authorises it.
 */
export function RequireAnyPermission(...keys: [string, string, ...string[]]) {
  for (const key of keys) assertPermissionKey(key);
  return SetMetadata(ANY_OF_PERMISSIONS, Object.freeze([...new Set(keys)]));
}

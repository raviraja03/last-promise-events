import { SetMetadata } from "@nestjs/common";

import { assertPermissionKey } from "./permission-key.js";

export const REQUIRED_PERMISSIONS = "lp:required-permissions";

/**
 * The caller must hold EVERY listed permission. Keys are checked when the module loads, so a typo
 * fails at startup (and in the test suite), never silently at request time.
 */
export function RequirePermission(...keys: [string, ...string[]]) {
  for (const key of keys) assertPermissionKey(key);
  return SetMetadata(REQUIRED_PERMISSIONS, Object.freeze([...new Set(keys)]));
}

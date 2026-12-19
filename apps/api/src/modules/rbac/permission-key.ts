/**
 * Permission keys (ADR-007): `<module>.<action>` or `<module>.<resource>.<action>`, lower-case, with
 * hyphens inside a segment. No wildcards: a role lists every key it grants.
 */
export const PERMISSION_KEY_PATTERN = /^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*){1,2}$/;

export function isPermissionKey(value: string): boolean {
  return PERMISSION_KEY_PATTERN.test(value);
}

export function assertPermissionKey(value: string): void {
  if (!isPermissionKey(value)) {
    throw new Error(`Invalid permission key "${value}": expected <module>.<resource?>.<action> (ADR-007)`);
  }
}

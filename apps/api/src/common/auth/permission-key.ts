/**
 * Permission keys (ADR-007): `<module>.<action>` or `<module>.<resource>.<action>`, lower-case, with
 * underscores inside a segment (PRD action names such as `check_in`, C4). No wildcards: a role lists
 * every key it grants. The same rule is a CHECK constraint on the `permissions` table.
 */
export const PERMISSION_KEY_PATTERN = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*){1,2}$/;

export function isPermissionKey(value: string): boolean {
  return PERMISSION_KEY_PATTERN.test(value);
}

export function assertPermissionKey(value: string): void {
  if (!isPermissionKey(value)) {
    throw new Error(`Invalid permission key "${value}": expected <module>.<resource?>.<action> (ADR-007)`);
  }
}

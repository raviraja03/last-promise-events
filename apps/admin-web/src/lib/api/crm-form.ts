import "server-only";

import { hasPermission } from "../auth/session";
import type { StaffSession } from "../auth/types";

import type { StaffOption } from "./crm-types";
import { type FormReader, mutate, type Method } from "./mutate";
import { staffApi } from "./staff-admin";

/**
 * Helpers for the Phase 6 (D24) enquiry, CRM and operations Server Actions. apps/api checks every
 * permission, scope, version and rule; these only turn form text into the JSON the API expects.
 */

/** Times are entered in India's time zone (the business operates in IST). */
export const ZONE = "Asia/Kolkata";

const INTERNAL_PATH = /^\/[a-z0-9-]+(\/[a-z0-9-]+)*$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The page to refresh after a change, from a hidden field; only admin-internal paths are accepted. */
export function pathOf(read: FormReader): string[] {
  const path = read.text("path");
  return INTERNAL_PATH.test(path) ? [path] : [];
}

/** A record ID from a hidden field (never interpolated into an API path unless it is a UUID). */
export function idOf(read: FormReader, name = "id"): string {
  const id = read.text(name);
  if (!UUID.test(id)) read.fail(name, "This record could not be identified; reload the page.");
  return id;
}

/** A yyyy-mm-dd date, or null when blank. */
export function dayOf(read: FormReader, name: string, label: string): string | null {
  const text = read.text(name);
  if (!text) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || Number.isNaN(Date.parse(`${text}T00:00:00Z`))) {
    read.fail(name, `${label}: enter a date.`);
    return null;
  }
  return text;
}

/** Runs the mutation unless the form had errors. */
export async function submit(
  read: FormReader,
  method: Method,
  path: string,
  body: unknown,
  success: string,
  revalidate: readonly string[],
  options: { reasonsInMessage?: boolean } = {},
) {
  const invalid = read.failed();
  if (invalid) return invalid;
  return mutate(method, path, body, success, revalidate, options);
}

/** Active staff to assign work to, when the caller may assign anything; null otherwise. */
export async function assigneesFor(
  session: StaffSession,
  ...permissions: string[]
): Promise<StaffOption[] | null> {
  if (!permissions.some((permission) => hasPermission(session, permission))) return null;
  const result = await staffApi<StaffOption[]>("/admin/crm/assignees");
  return result.ok ? result.data : null;
}

/** Reads one search parameter as bounded text. */
export function paramReader(params: Record<string, string | string[] | undefined>) {
  return (name: string, max = 100) =>
    typeof params[name] === "string" ? (params[name] as string).slice(0, max) : "";
}

/** A value from a fixed list, or "". */
export const oneOf = (value: string, values: readonly string[]) => (values.includes(value) ? value : "");

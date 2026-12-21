import "server-only";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { fieldErrorsOf, messageOf } from "../auth/staff-api";
import { field, type FormState } from "../forms";
import { parseWholeNumber, zonedLocalToIso } from "../catalogue-format";

import { staffApi } from "./staff-admin";

/**
 * Shared plumbing for the catalogue, events, media and CMS Server Actions (Phase 5). Each action is a thin
 * call to apps/api, which checks the permission, scope, version and every business rule and writes the
 * audit record. The parsing here only turns form text into the JSON types the API expects; it never
 * decides what is allowed.
 */

export type Method = "POST" | "PATCH" | "PUT" | "DELETE";

export async function mutate(
  method: Method,
  path: string,
  body: unknown,
  success: string,
  revalidate: readonly string[],
  options: { reasonsInMessage?: boolean } = {},
): Promise<FormState & { data?: unknown }> {
  const result = await staffApi(path, { method, body });
  if (!result.ok) {
    if (result.status === 401) redirect("/login");
    // Lifecycle buttons have no inputs for the fields a refusal names (e.g. "consent"), so the
    // reasons go into the message instead.
    const reasons = options.reasonsInMessage ? Object.values(result.fields ?? {}) : [];
    const message = [messageOf(result), ...reasons].join(" ");
    return { message, tone: "danger", fieldErrors: fieldErrorsOf(result) };
  }
  for (const target of revalidate) revalidatePath(target);
  return { done: true, tone: "success", message: success, data: result.data };
}

/** Collects field errors while a form is parsed; `failed()` is the state to return when any were found. */
export class FormReader {
  readonly errors: Record<string, string[]> = {};
  private readonly data: FormData;

  constructor(data: FormData) {
    this.data = data;
  }

  /** Trimmed text; "" when absent. */
  text(name: string): string {
    return field(this.data, name) ?? "";
  }

  /** Trimmed text, or null when blank (clears an optional field). */
  optional(name: string): string | null {
    return this.text(name) || null;
  }

  /** Every value of a multi-select. */
  all(name: string): string[] {
    return this.data.getAll(name).filter((value): value is string => typeof value === "string" && !!value);
  }

  /** A yes/no select. */
  flag(name: string): boolean {
    return this.text(name) === "true";
  }

  /** A whole number, null when blank; records an error for anything else. */
  number(name: string, label: string): number | null {
    const value = parseWholeNumber(this.text(name));
    if (value === undefined) {
      this.fail(name, `${label} must be a whole number.`);
      return null;
    }
    return value;
  }

  /** A decimal, null when blank (coordinates). */
  decimal(name: string, label: string): number | null {
    const text = this.text(name);
    if (!text) return null;
    const value = Number(text);
    if (!/^-?\d{1,3}(\.\d{1,8})?$/.test(text) || !Number.isFinite(value)) {
      this.fail(name, `${label} must be a decimal number.`);
      return null;
    }
    return value;
  }

  /** A `datetime-local` value in `timeZone` as an ISO instant; null when blank. */
  instant(name: string, timeZone: string, label: string): string | null {
    const text = this.text(name);
    if (!text) return null;
    const iso = zonedLocalToIso(text, timeZone);
    if (!iso) this.fail(name, `${label}: enter a date and time.`);
    return iso;
  }

  /** The `version` the form was rendered with (optimistic concurrency). */
  version(): number {
    return Number(this.text("version")) || 0;
  }

  require(name: string, label: string): string {
    const value = this.text(name);
    if (!value) this.fail(name, `${label} is required.`);
    return value;
  }

  fail(name: string, message: string): void {
    (this.errors[name] ??= []).push(message);
  }

  failed(): FormState | null {
    return Object.keys(this.errors).length > 0
      ? { fieldErrors: this.errors, tone: "danger", message: "Check the highlighted fields." }
      : null;
  }
}

/** Lifecycle reasons: required for reject, unpublish and archive; recorded in the audit log. */
export function reasonOf(read: FormReader, required: boolean): string | undefined {
  const reason = read.text("reason");
  if (required && (reason.length < 5 || reason.length > 500)) {
    read.fail("reason", "Give a reason (5 to 500 characters); it is recorded in the history.");
  }
  return reason || undefined;
}

/** The state every form Server Action returns (rendered by the shared form components). */
export type FormState = {
  message?: string;
  tone?: "info" | "warning" | "danger" | "success";
  fieldErrors?: Record<string, string[] | undefined>;
  /** Set when the action completed and the form should show its result instead of resetting. */
  done?: boolean;
  /** Shown once after MFA enrolment, never stored by admin-web. */
  recoveryCodes?: string[];
  continueHref?: string;
  /** Submitted values to show again after a refused submission (never secrets such as passwords). */
  values?: Record<string, string>;
};

/** Reads a trimmed string field; null when absent. */
export function field(formData: FormData, name: string): string | null {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : null;
}

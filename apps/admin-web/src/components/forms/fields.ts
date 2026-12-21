/** Field descriptions for `ActionForm` (plain data, shared by Server and Client Components). */
export type FormField = {
  name: string;
  label: string;
  type?:
    | "text"
    | "email"
    | "password"
    | "select"
    | "textarea"
    | "hidden"
    | "date"
    | "datetime-local"
    | "url"
    | "file";
  /** A multi-select; pre-selected values come from `defaultValues`. */
  multiple?: boolean;
  defaultValues?: readonly string[];
  /** For `file`: the accepted types, e.g. "image/jpeg,image/png". */
  accept?: string;
  rows?: number;
  autoComplete?: string;
  inputMode?: "numeric" | "text" | "email";
  options?: readonly { value: string; label: string }[];
  hint?: string;
  required?: boolean;
  defaultValue?: string;
  placeholder?: string;
  maxLength?: number;
};

/** The mandatory reason every access change records in the audit log (5 to 500 characters). */
export const REASON_FIELD: FormField = {
  name: "reason",
  label: "Reason",
  type: "textarea",
  required: true,
  hint: "Recorded in the audit log (5 to 500 characters).",
};

export const hidden = (name: string, value: string): FormField => ({
  name,
  label: name,
  type: "hidden",
  defaultValue: value,
});

export const NEW_PASSWORD_FIELDS: readonly FormField[] = [
  {
    name: "password",
    label: "New password",
    type: "password",
    autoComplete: "new-password",
    required: true,
    hint: "At least 12 characters. A long phrase is easiest to remember.",
  },
  {
    name: "confirm",
    label: "Repeat the new password",
    type: "password",
    autoComplete: "new-password",
    required: true,
  },
];

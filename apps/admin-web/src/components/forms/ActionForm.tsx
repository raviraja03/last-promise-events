"use client";

import Link from "next/link";
import { startTransition, useActionState, useEffect, useId, useRef } from "react";

import { Alert, Button, type ButtonProps } from "@/components/ui";
import type { FormState } from "@/lib/forms";

import styles from "./forms.module.css";

import type { FormField } from "./fields";

export type { FormField } from "./fields";

/**
 * A form bound to a Server Action that returns `FormState`. Field errors come from the action (which mirrors
 * apps/api's validation); the API remains the authority for every check.
 *
 * Submission goes through `onSubmit` + `startTransition` rather than React's automatic form-action path,
 * so a refused submission keeps what the user typed; the form is reset only when the action succeeds.
 * The `action` prop stays for submissions made before hydration.
 */
export function ActionForm({
  action,
  fields,
  submitLabel,
  pendingLabel,
  variant = "primary",
  layout = "stacked",
  hideOnDone = false,
  confirmMessage,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  fields: readonly FormField[];
  submitLabel: string;
  pendingLabel?: string;
  variant?: ButtonProps["variant"];
  layout?: "stacked" | "inline" | "grid";
  hideOnDone?: boolean;
  confirmMessage?: string;
}) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(action, {});
  const formRef = useRef<HTMLFormElement>(null);
  // A page can hold several forms with the same field names (one edit form per row), so IDs are per form.
  const formId = useId().replace(/[^\w-]/g, "");
  useEffect(() => {
    if (state.done) formRef.current?.reset();
  }, [state]);
  const message = state.message ? (
    <Alert tone={state.tone === "success" ? "info" : (state.tone ?? "danger")}>
      <span className={styles.message}>{state.message}</span>
      {state.continueHref ? (
        <>
          {" "}
          <Link href={state.continueHref}>Continue</Link>
        </>
      ) : null}
    </Alert>
  ) : null;

  if (state.done && hideOnDone) return message;

  return (
    <form
      ref={formRef}
      action={formAction}
      className={layout === "stacked" ? styles.form : `${styles.form} ${styles[layout]}`}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (pending || (confirmMessage && !window.confirm(confirmMessage))) return;
        const formData = new FormData(event.currentTarget);
        startTransition(() => formAction(formData));
      }}
    >
      {message}
      {fields.map((input) => {
        if (input.type === "hidden") {
          return <input key={input.name} type="hidden" name={input.name} value={input.defaultValue ?? ""} />;
        }
        const id = `field-${input.name}-${formId}`;
        const error = state.fieldErrors?.[input.name]?.[0];
        const describedBy =
          [error ? `${id}-error` : null, input.hint ? `${id}-hint` : null].filter(Boolean).join(" ") ||
          undefined;
        const common = {
          id,
          name: input.name,
          required: input.required,
          defaultValue: input.multiple ? input.defaultValues : input.defaultValue,
          "aria-invalid": error ? true : undefined,
          "aria-describedby": describedBy,
        } as const;
        return (
          <div
            key={input.name}
            className={input.type === "textarea" ? `${styles.field} ${styles.wide}` : styles.field}
          >
            <label htmlFor={id} className={styles.label}>
              {input.label}
            </label>
            {input.type === "select" ? (
              <select {...common} multiple={input.multiple} className={styles.select}>
                {input.options?.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            ) : input.type === "textarea" ? (
              <textarea
                {...common}
                className={styles.textarea}
                maxLength={input.maxLength ?? 500}
                placeholder={input.placeholder}
                rows={input.rows}
              />
            ) : input.type === "file" ? (
              <input
                id={id}
                name={input.name}
                type="file"
                required={input.required}
                accept={input.accept}
                className={styles.input}
                aria-invalid={error ? true : undefined}
                aria-describedby={describedBy}
              />
            ) : (
              <input
                {...common}
                type={input.type ?? "text"}
                className={styles.input}
                autoComplete={input.autoComplete}
                inputMode={input.inputMode}
                placeholder={input.placeholder}
                maxLength={input.maxLength}
              />
            )}
            {input.hint ? (
              <p id={`${id}-hint`} className={styles.hint}>
                {input.hint}
              </p>
            ) : null}
            {error ? (
              <p id={`${id}-error`} className={styles.fieldError}>
                {error}
              </p>
            ) : null}
          </div>
        );
      })}
      <div className={styles.actions}>
        <Button type="submit" variant={variant} disabled={pending}>
          {pending ? (pendingLabel ?? "Saving…") : submitLabel}
        </Button>
      </div>
    </form>
  );
}

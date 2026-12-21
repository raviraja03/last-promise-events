"use client";

import { startTransition, useActionState } from "react";

import { replaceRoleGrants } from "@/app/actions/access";
import formStyles from "@/components/forms/forms.module.css";
import { Alert, Badge, Button } from "@/components/ui";
import type { PermissionDefinition } from "@/lib/api/staff-types";
import type { FormState } from "@/lib/forms";

import styles from "../../access.module.css";

const SCOPE_LABEL: Record<string, string> = {
  GLOBAL: "Everywhere",
  DEPARTMENT: "Own departments",
  CITY: "Own cities",
  EVENT: "Own events",
  ASSIGNED_LEAD: "Assigned leads",
  OWNED_RECORD: "Own records",
};
const RISK_TONE = { normal: "neutral", high: "warning", critical: "danger" } as const;

/** Tick the permission × scope pairs the role grants. Saving replaces all of the role's grants. */
export function GrantEditor({
  roleId,
  permissions,
  granted,
}: {
  roleId: string;
  permissions: readonly PermissionDefinition[];
  granted: readonly string[];
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(replaceRoleGrants, {});
  const current = new Set(granted);
  const reasonError = state.fieldErrors?.reason?.[0];
  return (
    <form
      action={action}
      className={formStyles.form}
      onSubmit={(event) => {
        // Submit outside React's automatic form reset so a refused save keeps the checkbox edits.
        event.preventDefault();
        if (pending) return;
        const formData = new FormData(event.currentTarget);
        startTransition(() => action(formData));
      }}
    >
      {state.message ? (
        <Alert tone={state.tone === "success" ? "info" : "danger"}>{state.message}</Alert>
      ) : null}
      <input type="hidden" name="roleId" value={roleId} />
      <div className={styles.grantGrid}>
        {permissions.map((permission) => (
          <div key={permission.key} className={styles.grantRow}>
            <div>
              <span className={styles.mono}>{permission.key}</span>{" "}
              <Badge tone={RISK_TONE[permission.riskLevel]}>{permission.riskLevel}</Badge>
              <div className={styles.muted}>{permission.description}</div>
            </div>
            <div className={styles.grantScopes}>
              {permission.scopes.map((scope) => {
                const value = `${permission.key}@${scope}`;
                return (
                  <label key={scope}>
                    <input type="checkbox" name="grant" value={value} defaultChecked={current.has(value)} />{" "}
                    {SCOPE_LABEL[scope] ?? scope}
                  </label>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <div className={formStyles.field}>
        <label htmlFor="grant-reason" className={formStyles.label}>
          Reason
        </label>
        <textarea
          id="grant-reason"
          name="reason"
          className={formStyles.textarea}
          maxLength={500}
          aria-invalid={reasonError ? true : undefined}
        />
        <p className={formStyles.hint}>
          Recorded in the audit log. Everyone holding this role is signed out when it changes.
        </p>
        {reasonError ? <p className={formStyles.fieldError}>{reasonError}</p> : null}
      </div>
      <div className={formStyles.actions}>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save grants"}
        </Button>
      </div>
    </form>
  );
}

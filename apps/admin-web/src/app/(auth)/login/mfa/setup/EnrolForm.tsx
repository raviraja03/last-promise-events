"use client";

import Link from "next/link";
import { useActionState } from "react";

import { confirmMfaEnrolment, type EnrolmentStart } from "@/app/actions/auth";
import formStyles from "@/components/forms/forms.module.css";
import { Alert, Button, ButtonLink } from "@/components/ui";
import type { FormState } from "@/lib/forms";

/**
 * Step 1: add the key to an authenticator. Step 2: confirm one code. Then the recovery codes, shown once.
 * The finished state is checked before the server-provided enrolment, which is null after confirmation.
 */
export function EnrolForm({ enrolment, next }: { enrolment: EnrolmentStart; next: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(confirmMfaEnrolment, {});

  if (state.done) {
    return (
      <>
        <Alert tone="warning" title="Save your recovery codes now">
          Each code signs you in once if you lose your phone. They are shown only this once; store them in a
          password manager.
        </Alert>
        <ul className={formStyles.codes} aria-label="Recovery codes">
          {state.recoveryCodes?.map((code) => (
            <li key={code}>{code}</li>
          ))}
        </ul>
        <ButtonLink href={state.continueHref ?? "/"} variant="primary">
          I have saved them. Continue
        </ButtonLink>
      </>
    );
  }

  if (enrolment === null) {
    return (
      <Alert tone="warning">
        This sign-in attempt has expired. <Link href="/login">Sign in again</Link>.
      </Alert>
    );
  }
  if ("error" in enrolment) return <Alert tone="danger">{enrolment.error}</Alert>;
  const { secret, otpauthUri } = enrolment;

  const error = state.fieldErrors?.code?.[0];
  return (
    <form action={action} className={formStyles.form} noValidate>
      {state.message ? (
        <Alert tone={state.tone === "warning" ? "warning" : "danger"}>{state.message}</Alert>
      ) : null}
      <ol>
        <li>
          In your authenticator app, add an account and enter this key (time-based):
          <p className={formStyles.secret}>{secret}</p>
          On a phone you can <a href={otpauthUri}>open it in your authenticator app</a> instead.
        </li>
        <li>Enter the 6-digit code the app shows.</li>
      </ol>
      <input type="hidden" name="next" value={next} />
      <div className={formStyles.field}>
        <label htmlFor="code" className={formStyles.label}>
          Authentication code
        </label>
        <input
          id="code"
          name="code"
          className={formStyles.input}
          autoComplete="one-time-code"
          inputMode="numeric"
          maxLength={6}
          required
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "code-error" : undefined}
        />
        {error ? (
          <p id="code-error" className={formStyles.fieldError}>
            {error}
          </p>
        ) : null}
      </div>
      <Button type="submit" disabled={pending} fullWidth>
        {pending ? "Checking…" : "Confirm and sign in"}
      </Button>
    </form>
  );
}

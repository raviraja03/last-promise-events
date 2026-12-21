"use client";

import { useActionState } from "react";

import { signInWithCredentials, type SignInState } from "@/app/actions/auth";
import { Alert, Button } from "@/components/ui";

import styles from "./login.module.css";

/**
 * Staff credential form (`api` mode). MFA (TOTP) follows as a second step on /login/mfa or /login/mfa/setup.
 * React resets the form after each attempt; the action echoes the email, which becomes the field default, so
 * a refused attempt keeps it (this also holds for input typed before hydration). The password is cleared.
 */
export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<SignInState, FormData>(signInWithCredentials, {});
  const emailError = state.fieldErrors?.email?.[0];
  const passwordError = state.fieldErrors?.password?.[0];

  return (
    <form action={action} className={styles.form} noValidate>
      <input type="hidden" name="next" value={next} />
      {state.message ? <Alert tone="warning">{state.message}</Alert> : null}
      <div className={styles.field}>
        <label htmlFor="email" className={styles.label}>
          Work email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          required
          defaultValue={state.values?.email ?? ""}
          className={styles.input}
          aria-invalid={emailError ? true : undefined}
          aria-describedby={emailError ? "email-error" : undefined}
        />
        {emailError ? (
          <p id="email-error" className={styles.fieldError}>
            {emailError}
          </p>
        ) : null}
      </div>
      <div className={styles.field}>
        <label htmlFor="password" className={styles.label}>
          Password
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          className={styles.input}
          aria-invalid={passwordError ? true : undefined}
          aria-describedby={passwordError ? "password-error" : undefined}
        />
        {passwordError ? (
          <p id="password-error" className={styles.fieldError}>
            {passwordError}
          </p>
        ) : null}
      </div>
      <Button type="submit" fullWidth disabled={pending}>
        {pending ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  );
}

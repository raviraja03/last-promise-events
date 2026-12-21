import Link from "next/link";
import { cookies } from "next/headers";
import { connection } from "next/server";

import { verifyMfa } from "@/app/actions/auth";
import { ActionForm } from "@/components/forms/ActionForm";
import { hidden } from "@/components/forms/fields";
import { Alert } from "@/components/ui";
import { decodeMfaChallenge, MFA_CHALLENGE_COOKIE } from "@/lib/auth/cookies";
import { safeRedirectPath } from "@/lib/auth/redirect";

import { AuthPanel } from "../../AuthPanel";

export const metadata = { title: "Verify sign-in" };

export default async function MfaPage({ searchParams }: PageProps<"/login/mfa">) {
  await connection();
  const next = safeRedirectPath((await searchParams).next);
  const challenge = decodeMfaChallenge((await cookies()).get(MFA_CHALLENGE_COOKIE)?.value);

  return (
    <AuthPanel title="Two-step verification" lead="Enter the 6-digit code from your authenticator app.">
      {challenge?.step === "verify" ? (
        <ActionForm
          action={verifyMfa}
          submitLabel="Verify"
          pendingLabel="Verifying…"
          fields={[
            hidden("next", next),
            {
              name: "code",
              label: "Authentication code",
              autoComplete: "one-time-code",
              inputMode: "numeric",
              required: true,
              maxLength: 24,
              hint: "Lost your phone? Enter one of your recovery codes instead.",
            },
          ]}
        />
      ) : (
        <Alert tone="warning">
          This sign-in attempt has expired. <Link href="/login">Sign in again</Link>.
        </Alert>
      )}
    </AuthPanel>
  );
}

import Link from "next/link";

import { requestPasswordReset } from "@/app/actions/auth";
import { ActionForm } from "@/components/forms/ActionForm";

import { AuthPanel } from "../AuthPanel";

export const metadata = { title: "Reset your password" };

export default function ForgotPasswordPage() {
  return (
    <AuthPanel title="Reset your password" lead="We will email a reset link to your staff address.">
      <ActionForm
        action={requestPasswordReset}
        submitLabel="Send reset link"
        pendingLabel="Sending…"
        hideOnDone
        fields={[
          { name: "email", label: "Work email", type: "email", autoComplete: "username", required: true },
        ]}
      />
      <p>
        <Link href="/login">Back to sign in</Link>
      </p>
    </AuthPanel>
  );
}

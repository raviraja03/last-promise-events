import { resetPassword } from "@/app/actions/auth";
import { ActionForm } from "@/components/forms/ActionForm";
import { hidden, NEW_PASSWORD_FIELDS } from "@/components/forms/fields";

import { AuthPanel } from "../AuthPanel";

export const metadata = { title: "Choose a new password" };

export default async function ResetPasswordPage({ searchParams }: PageProps<"/reset-password">) {
  const token = (await searchParams).token;
  return (
    <AuthPanel
      title="Choose a new password"
      lead="Every signed-in session will be signed out. Two-step verification stays as it is."
    >
      <ActionForm
        action={resetPassword}
        submitLabel="Change password"
        pendingLabel="Changing…"
        hideOnDone
        fields={[hidden("token", typeof token === "string" ? token : ""), ...NEW_PASSWORD_FIELDS]}
      />
    </AuthPanel>
  );
}

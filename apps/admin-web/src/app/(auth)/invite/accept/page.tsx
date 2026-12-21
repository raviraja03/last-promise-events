import Link from "next/link";
import { headers } from "next/headers";
import { connection } from "next/server";

import { acceptInvitation } from "@/app/actions/auth";
import { ActionForm } from "@/components/forms/ActionForm";
import { hidden, NEW_PASSWORD_FIELDS } from "@/components/forms/fields";
import { Alert } from "@/components/ui";
import { callStaffApi, clientIpFrom } from "@/lib/auth/staff-api";
import { getServerEnv } from "@/lib/server-env";

import { AuthPanel } from "../../AuthPanel";

export const metadata = { title: "Accept your invitation" };

export default async function AcceptInvitationPage({ searchParams }: PageProps<"/invite/accept">) {
  await connection();
  const raw = (await searchParams).token;
  const token = typeof raw === "string" ? raw : "";
  const requestHeaders = await headers();
  const invitation = token
    ? await callStaffApi<{ email: string; fullName: string }>(
        getServerEnv().ADMIN_API_BASE_URL,
        "/admin/auth/invitations/inspect",
        {
          body: { token },
          clientIp: clientIpFrom(requestHeaders),
        },
      )
    : null;

  if (!invitation?.ok) {
    return (
      <AuthPanel title="Invitation">
        <Alert tone="danger">
          This invitation link is invalid, already used or expired. Ask an administrator to resend it, or{" "}
          <Link href="/login">sign in</Link> if your account is already set up.
        </Alert>
      </AuthPanel>
    );
  }

  return (
    <AuthPanel
      title={`Welcome, ${invitation.data.fullName}`}
      lead={`Choose a password for ${invitation.data.email}. You will set up an authenticator app when you first sign in.`}
    >
      <ActionForm
        action={acceptInvitation}
        submitLabel="Activate my account"
        pendingLabel="Activating…"
        hideOnDone
        fields={[hidden("token", token), ...NEW_PASSWORD_FIELDS]}
      />
    </AuthPanel>
  );
}

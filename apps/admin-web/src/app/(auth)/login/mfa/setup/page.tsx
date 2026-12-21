import { connection } from "next/server";

import { startMfaEnrolment } from "@/app/actions/auth";
import { safeRedirectPath } from "@/lib/auth/redirect";

import { AuthPanel } from "../../../AuthPanel";
import { EnrolForm } from "./EnrolForm";

export const metadata = { title: "Set up two-step verification" };

/** Groups the base32 secret in fours so it can be typed into an authenticator app. */
const grouped = (secret: string) => secret.match(/.{1,4}/g)?.join(" ") ?? secret;

export default async function MfaSetupPage({ searchParams }: PageProps<"/login/mfa/setup">) {
  await connection();
  const next = safeRedirectPath((await searchParams).next);
  const enrolment = await startMfaEnrolment();

  // EnrolForm is always rendered in the same place: confirming sets the session cookies and clears the
  // challenge, which re-renders this page with no enrolment; the client form must keep its state so the
  // one-time recovery codes stay on screen.
  return (
    <AuthPanel
      title="Set up two-step verification"
      lead="Your role requires an authenticator app (for example Google Authenticator, Microsoft Authenticator or 1Password)."
    >
      <EnrolForm
        enrolment={
          enrolment === null || "error" in enrolment
            ? enrolment
            : { secret: grouped(enrolment.secret), otpauthUri: enrolment.otpauthUri }
        }
        next={next}
      />
    </AuthPanel>
  );
}

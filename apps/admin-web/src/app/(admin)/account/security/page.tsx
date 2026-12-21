import { revokeOtherOwnSessions, revokeOwnSession } from "@/app/actions/access";
import { changePassword } from "@/app/actions/auth";
import { ActionForm } from "@/components/forms/ActionForm";
import { hidden, NEW_PASSWORD_FIELDS } from "@/components/forms/fields";
import { Alert, Badge, Card, ErrorState, PageHeader } from "@/components/ui";
import { loadPage } from "@/lib/api/staff-admin";
import { formatDateTime, type StaffSessionRow } from "@/lib/api/staff-types";
import { requireSession } from "@/lib/auth/session";

import styles from "../../access/access.module.css";

export const metadata = { title: "Account security" };

/** Every signed-in staff member: own sessions and password (ADR-006 §7). No permission needed. */
export default async function AccountSecurityPage() {
  const session = await requireSession("/account/security");
  if (session.mode !== "api") {
    return (
      <>
        <PageHeader title="Account security" />
        <Alert tone="warning">
          The development placeholder has no real account. Use ADMIN_AUTH_MODE=api.
        </Alert>
      </>
    );
  }
  const sessions = await loadPage<StaffSessionRow[]>("/admin/me/sessions", "/account/security");
  if (sessions.kind !== "ok")
    return <ErrorState reference={sessions.kind === "error" ? sessions.failure.requestId : undefined} />;

  return (
    <>
      <PageHeader
        eyebrow="Your account"
        title="Account security"
        description={`${session.user.name} · ${session.user.email}`}
      />
      <div className={styles.columns}>
        <Card
          title="Where you are signed in"
          description="Sessions end after 30 minutes without activity, and always after 12 hours."
        >
          <table className={styles.table}>
            <tbody>
              {sessions.data.map((row) => (
                <tr key={row.id}>
                  <td>
                    {row.userAgent?.slice(0, 80) ?? "Unknown browser"}{" "}
                    {row.current ? <Badge tone="accent">this browser</Badge> : null}
                    <div className={styles.muted}>
                      Signed in {formatDateTime(row.createdAt)} · last active {formatDateTime(row.lastUsedAt)}
                    </div>
                  </td>
                  <td>
                    {row.current ? null : (
                      <ActionForm
                        action={revokeOwnSession}
                        variant="secondary"
                        submitLabel="Sign out"
                        fields={[hidden("sessionId", row.id)]}
                      />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {sessions.data.length > 1 ? (
            <ActionForm
              action={revokeOtherOwnSessions}
              variant="danger"
              submitLabel="Sign out everywhere else"
              fields={[]}
            />
          ) : null}
        </Card>
        <Card
          title="Change password"
          description="Changing your password signs you out everywhere, including here."
        >
          <ActionForm
            action={changePassword}
            submitLabel="Change password"
            fields={[
              {
                name: "currentPassword",
                label: "Current password",
                type: "password",
                autoComplete: "current-password",
                required: true,
              },
              ...NEW_PASSWORD_FIELDS,
            ]}
          />
        </Card>
      </div>
    </>
  );
}

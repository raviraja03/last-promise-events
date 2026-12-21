import Link from "next/link";

import { cancelMessage, retryMessage } from "@/app/actions/notifications";
import { ActionForm } from "@/components/forms/ActionForm";
import { hidden } from "@/components/forms/fields";
import { AccessDeniedState, Badge, Card, EmptyState, ErrorState, PageHeader } from "@/components/ui";
import { label } from "@/lib/api/crm-types";
import {
  attemptTone,
  CHANNEL_LABELS,
  type MessageDetail,
  messageTone,
  sourceLink,
} from "@/lib/api/notification-types";
import { loadPage } from "@/lib/api/staff-admin";
import { formatDateTime } from "@/lib/api/staff-types";
import { hasPermission, requirePermission } from "@/lib/auth/session";

import crm from "@/components/crm/crm.module.css";
import styles from "../../content.module.css";

export const metadata = { title: "Message" };

export default async function MessagePage({ params }: PageProps<"/notifications/[id]">) {
  const { id } = await params;
  const path = `/notifications/${id}`;
  const { session, allowed } = await requirePermission("notifications.logs.read", path);
  if (!allowed) return <AccessDeniedState permission="notifications.logs.read" />;

  const result = await loadPage<MessageDetail>(`/admin/notifications/messages/${id}`, path);
  if (result.kind === "denied") return <AccessDeniedState permission="notifications.logs.read" />;
  if (result.kind === "error") return <ErrorState reference={result.failure.requestId} />;
  const message = result.data;

  // UX only: apps/api checks notifications.manage, the status and the version again.
  const canManage = hasPermission(session, "notifications.manage");
  const canRetry = canManage && (message.status === "FAILED" || message.status === "CANCELLED");
  const retryBlocked = message.secretVariables.length > 0 && !message.secretsHeld;
  const canCancel = canManage && message.status === "QUEUED";
  const source = sourceLink(message.sourceType, message.sourceId);
  const variables = Object.entries(message.variables ?? {});

  return (
    <>
      <PageHeader
        eyebrow="Notifications · Message"
        title={message.templateName}
        description={`${CHANNEL_LABELS[message.channel]} to ${message.recipient} · ${formatDateTime(message.createdAt)}`}
      />
      <div className={styles.columns}>
        <div className={styles.stack}>
          <Card title="Delivery">
            <div className={styles.badges}>
              <Badge tone={messageTone(message.status)}>{label(message.status)}</Badge>
              <Badge>{label(message.audience)}</Badge>
            </div>
            <dl className={styles.definition}>
              <dt>Template</dt>
              <dd className={styles.mono}>{message.templateKey}</dd>
              <dt>To</dt>
              <dd className={styles.mono}>{message.recipient}</dd>
              {message.subject ? (
                <>
                  <dt>Subject</dt>
                  <dd>{message.subject}</dd>
                </>
              ) : null}
              <dt>Attempts</dt>
              <dd>
                {message.attempts} of {message.maxAttempts}
              </dd>
              {message.status === "QUEUED" && message.nextAttemptAt ? (
                <>
                  <dt>Next attempt</dt>
                  <dd>{formatDateTime(message.nextAttemptAt)}</dd>
                </>
              ) : null}
              <dt>Provider</dt>
              <dd>{message.provider ?? "—"}</dd>
              {message.sentAt ? (
                <>
                  <dt>Sent</dt>
                  <dd>{formatDateTime(message.sentAt)}</dd>
                </>
              ) : null}
              {message.failedAt ? (
                <>
                  <dt>Failed</dt>
                  <dd>
                    {formatDateTime(message.failedAt)}
                    <div className={styles.muted}>
                      {message.lastErrorCode}: {message.lastError}
                    </div>
                  </dd>
                </>
              ) : null}
              {message.cancelledAt ? (
                <>
                  <dt>Cancelled</dt>
                  <dd>
                    {formatDateTime(message.cancelledAt)}
                    {message.cancelledByName ? ` by ${message.cancelledByName}` : ""}
                  </dd>
                </>
              ) : null}
              {message.attachmentCount > 0 ? (
                <>
                  <dt>Attachments</dt>
                  <dd>{message.attachmentCount} (built at each attempt, never stored)</dd>
                </>
              ) : null}
              {message.sourceId ? (
                <>
                  <dt>About</dt>
                  <dd>
                    {source ? (
                      <Link href={source}>{label(message.sourceType)}</Link>
                    ) : (
                      label(message.sourceType)
                    )}
                  </dd>
                </>
              ) : null}
            </dl>
          </Card>

          <Card
            title="Values"
            description="What the template was filled with. One-time secrets (codes, links) are sealed, never shown, and erased once the message is final."
          >
            {variables.length === 0 ? (
              <EmptyState title="No values" />
            ) : (
              <dl className={styles.definition}>
                {variables.map(([name, value]) => (
                  <div key={name}>
                    <dt className={styles.mono}>{name}</dt>
                    <dd className={crm.preLine}>{value}</dd>
                  </div>
                ))}
              </dl>
            )}
            {message.secretVariables.length > 0 ? (
              <p className={styles.muted}>
                Secret values: {message.secretVariables.join(", ")} (
                {message.secretsHeld ? "sealed" : "erased"})
              </p>
            ) : null}
          </Card>

          <Card title="Attempts">
            {message.attemptLog.length === 0 ? (
              <EmptyState title="Not attempted yet" />
            ) : (
              <ul className={crm.timeline}>
                {message.attemptLog.map((attempt) => (
                  <li key={attempt.attempt}>
                    <Badge tone={attemptTone(attempt.outcome)}>{label(attempt.outcome)}</Badge>{" "}
                    <span className={crm.muted}>
                      Attempt {attempt.attempt} · {attempt.provider} · {attempt.durationMs} ms
                    </span>
                    <div className={crm.muted}>{formatDateTime(attempt.createdAt)}</div>
                    {attempt.errorCode ? (
                      <div>
                        {attempt.errorCode}: {attempt.errorMessage}
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className={styles.stack}>
          {canRetry ? (
            <Card
              title="Send again"
              description={
                retryBlocked
                  ? "This message held a one-time secret that has been erased; it cannot be sent again. The workflow must issue a new one."
                  : "Queue the message again with a fresh set of attempts."
              }
            >
              {retryBlocked ? null : (
                <ActionForm
                  action={retryMessage}
                  submitLabel="Send again"
                  variant="secondary"
                  fields={[hidden("id", message.id), hidden("version", String(message.version))]}
                />
              )}
            </Card>
          ) : null}
          {canCancel ? (
            <Card title="Cancel" description="Stop a queued message from being sent.">
              <ActionForm
                action={cancelMessage}
                submitLabel="Cancel message"
                variant="danger"
                confirmMessage="Cancel this message? It will not be sent."
                fields={[
                  hidden("id", message.id),
                  hidden("version", String(message.version)),
                  {
                    name: "reason",
                    label: "Reason",
                    type: "textarea",
                    required: true,
                    hint: "Recorded in the audit trail (5 to 500 characters).",
                  },
                ]}
              />
            </Card>
          ) : null}
        </div>
      </div>
    </>
  );
}

import Link from "next/link";

import { retryFailedMessages } from "@/app/actions/notifications";
import { ActionForm } from "@/components/forms/ActionForm";
import {
  AccessDeniedState,
  Badge,
  ButtonLink,
  Card,
  EmptyState,
  ErrorState,
  PageHeader,
} from "@/components/ui";
import { oneOf, paramReader } from "@/lib/api/crm-form";
import { label, options } from "@/lib/api/crm-types";
import {
  CHANNEL_LABELS,
  CHANNELS,
  MESSAGE_STATUSES,
  type MessageSummary,
  messageTone,
  type Monitoring,
  TEMPLATE_KEY,
} from "@/lib/api/notification-types";
import { loadPage } from "@/lib/api/staff-admin";
import { formatDateTime, type PageMeta } from "@/lib/api/staff-types";
import { hasPermission, requirePermission } from "@/lib/auth/session";

import crm from "@/components/crm/crm.module.css";
import styles from "../content.module.css";

export const metadata = { title: "Delivery log" };

const PATH = "/notifications";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function age(seconds: number | null): string {
  if (!seconds) return "none";
  if (seconds < 120) return `${seconds} s`;
  if (seconds < 7_200) return `${Math.round(seconds / 60)} min`;
  return `${Math.round(seconds / 3_600)} h`;
}

export default async function DeliveryLogPage({ searchParams }: PageProps<"/notifications">) {
  const { session, allowed } = await requirePermission("notifications.logs.read", PATH);
  if (!allowed) return <AccessDeniedState permission="notifications.logs.read" />;

  const text = paramReader(await searchParams);
  const status = oneOf(text("status"), MESSAGE_STATUSES);
  const channel = oneOf(text("channel"), CHANNELS);
  const templateKey = TEMPLATE_KEY.test(text("templateKey")) ? text("templateKey") : "";
  const recipient = text("recipient", 320);
  const sourceId = UUID.test(text("sourceId")) ? text("sourceId") : "";
  const page = Math.max(1, Number.parseInt(text("page") || "1", 10) || 1);
  const filters: Record<string, string> = {
    ...(status ? { status } : {}),
    ...(channel ? { channel } : {}),
    ...(templateKey ? { templateKey } : {}),
    ...(recipient.length >= 3 ? { recipient } : {}),
    ...(sourceId ? { sourceId } : {}),
  };

  const [list, monitoring] = await Promise.all([
    loadPage<MessageSummary[]>(
      `/admin/notifications/messages?${new URLSearchParams({ ...filters, page: String(page), pageSize: "50" })}`,
      PATH,
    ),
    loadPage<Monitoring>("/admin/notifications/monitoring", PATH),
  ]);
  if (list.kind === "denied") return <AccessDeniedState permission="notifications.logs.read" />;
  if (list.kind === "error") return <ErrorState reference={list.failure.requestId} />;
  const meta = list.meta as PageMeta | undefined;
  const pageLink = (target: number) => `${PATH}?${new URLSearchParams({ ...filters, page: String(target) })}`;
  const stats = monitoring.kind === "ok" ? monitoring.data : null;
  const canManage = hasPermission(session, "notifications.manage");
  const failed = stats?.byStatus.FAILED ?? 0;

  return (
    <>
      <PageHeader
        eyebrow="Notifications"
        title="Delivery log"
        description="Every message the platform sends: queued, sent, retrying or failed. Addresses are masked; message text with one-time secrets is never stored."
        actions={
          hasPermission(session, "notifications.templates.read") ? (
            <ButtonLink href="/notifications/templates" variant="secondary">
              Templates
            </ButtonLink>
          ) : undefined
        }
      />
      {stats ? (
        <Card
          title={`Last ${stats.windowHours} hours`}
          description={`Queue: ${stats.queue === "bullmq" ? "BullMQ (Redis)" : "database poller"} · E-mail: ${stats.providers.EMAIL} · SMS: ${stats.providers.SMS} · Push: ${stats.providers.PUSH}`}
        >
          <dl className={crm.stats}>
            {MESSAGE_STATUSES.map((value) => (
              <div key={value}>
                <dt>{label(value)}</dt>
                <dd>{stats.byStatus[value] ?? 0}</dd>
              </div>
            ))}
            <div>
              <dt>Waiting to send</dt>
              <dd>{stats.backlog}</dd>
            </div>
            <div>
              <dt>Oldest waiting</dt>
              <dd>{age(stats.oldestDueSeconds)}</dd>
            </div>
            <div>
              <dt>Failed attempts</dt>
              <dd>
                {stats.attemptFailureRate === null ? "—" : `${Math.round(stats.attemptFailureRate * 100)}%`}
              </dd>
            </div>
          </dl>
          {stats.topErrors.length > 0 ? (
            <p className={styles.muted}>
              Most frequent errors:{" "}
              {stats.topErrors.map((error) => `${error.code} (${error.count})`).join(", ")}
            </p>
          ) : null}
        </Card>
      ) : null}
      {canManage && failed > 0 ? (
        <Card
          title="Failed messages"
          description="Queue every failed message again (up to 100 at a time) with a fresh set of attempts. Messages whose one-time secrets have expired cannot be retried."
        >
          <ActionForm
            action={retryFailedMessages}
            submitLabel="Retry failed messages"
            variant="secondary"
            confirmMessage="Queue all failed messages again?"
            fields={[]}
          />
        </Card>
      ) : null}
      <Card title="Messages">
        <form className={styles.filters} method="get">
          <label>
            Status
            <select name="status" defaultValue={status}>
              {options(MESSAGE_STATUSES, "Any").map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Channel
            <select name="channel" defaultValue={channel}>
              <option value="">Any</option>
              {CHANNELS.map((value) => (
                <option key={value} value={value}>
                  {CHANNEL_LABELS[value]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Template
            <input
              name="templateKey"
              defaultValue={templateKey}
              placeholder="booking.confirmed"
              maxLength={60}
            />
          </label>
          <label>
            Recipient
            <input
              name="recipient"
              defaultValue={recipient}
              placeholder="Exact e-mail or +91 number"
              maxLength={320}
            />
          </label>
          {sourceId ? <input type="hidden" name="sourceId" value={sourceId} /> : null}
          <button type="submit">Filter</button>
          {Object.keys(filters).length ? <Link href={PATH}>Clear</Link> : null}
        </form>
        {list.data.length === 0 ? (
          <EmptyState
            title="No messages"
            description={Object.keys(filters).length ? "No message matches these filters." : undefined}
          />
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Message</th>
                  <th scope="col">Status</th>
                  <th scope="col">To</th>
                  <th scope="col">Attempts</th>
                  <th scope="col">Created</th>
                </tr>
              </thead>
              <tbody>
                {list.data.map((message) => (
                  <tr key={message.id}>
                    <td>
                      <Link href={`/notifications/${message.id}`}>{message.templateName}</Link>
                      <div className={styles.muted}>
                        {CHANNEL_LABELS[message.channel]} ·{" "}
                        <span className={styles.mono}>{message.templateKey}</span>
                      </div>
                    </td>
                    <td>
                      <Badge tone={messageTone(message.status)}>{label(message.status)}</Badge>
                      {message.lastErrorCode ? (
                        <div className={styles.muted}>{message.lastErrorCode}</div>
                      ) : null}
                    </td>
                    <td className={styles.mono}>{message.recipient}</td>
                    <td>
                      {message.attempts} of {message.maxAttempts}
                      {message.nextAttemptAt && message.attempts > 0 ? (
                        <div className={styles.muted}>Next {formatDateTime(message.nextAttemptAt)}</div>
                      ) : null}
                    </td>
                    <td className={styles.muted}>{formatDateTime(message.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {meta && meta.totalPages > 1 ? (
          <nav className={styles.pager} aria-label="Pages">
            {page > 1 ? <Link href={pageLink(page - 1)}>Previous</Link> : null}
            <span>
              Page {meta.page} of {meta.totalPages} ({meta.totalItems} messages)
            </span>
            {page < meta.totalPages ? <Link href={pageLink(page + 1)}>Next</Link> : null}
          </nav>
        ) : null}
      </Card>
    </>
  );
}

import Link from "next/link";

import { resolveIssue, runReconciliation } from "@/app/actions/bookings";
import { ActionForm } from "@/components/forms/ActionForm";
import { hidden } from "@/components/forms/fields";
import { AccessDeniedState, Badge, Card, EmptyState, ErrorState, PageHeader } from "@/components/ui";
import {
  bookingTone,
  EVENT_OUTCOMES,
  ISSUE_KINDS,
  ISSUE_STATUSES,
  type PaymentEvent,
  type ReconciliationIssue,
} from "@/lib/api/booking-types";
import { oneOf, paramReader } from "@/lib/api/crm-form";
import { label, options } from "@/lib/api/crm-types";
import { loadPage, staffApi } from "@/lib/api/staff-admin";
import { formatDateTime, type PageMeta } from "@/lib/api/staff-types";
import { hasPermission, requirePermission } from "@/lib/auth/session";
import { formatPrice } from "@/lib/catalogue-format";

import crm from "@/components/crm/crm.module.css";
import styles from "../../content.module.css";

export const metadata = { title: "Reconciliation" };

const PATH = "/payments/reconciliation";

export default async function ReconciliationPage({ searchParams }: PageProps<"/payments/reconciliation">) {
  const { session, allowed } = await requirePermission("payments.read", PATH);
  if (!allowed) return <AccessDeniedState permission="payments.read" />;

  const text = paramReader(await searchParams);
  const status = oneOf(text("status"), ISSUE_STATUSES) || "OPEN";
  const kind = oneOf(text("kind"), ISSUE_KINDS);
  const outcome = oneOf(text("outcome"), EVENT_OUTCOMES);
  const page = Math.max(1, Number.parseInt(text("page") || "1", 10) || 1);
  const filters = { status, ...(kind ? { kind } : {}) };

  const [issues, events] = await Promise.all([
    loadPage<ReconciliationIssue[]>(
      `/admin/payments/reconciliation/issues?${new URLSearchParams({ ...filters, page: String(page), pageSize: "25" })}`,
      PATH,
    ),
    staffApi<PaymentEvent[]>(
      `/admin/payments/events?${new URLSearchParams({ ...(outcome ? { outcome } : {}), pageSize: "25" })}`,
    ),
  ]);
  if (issues.kind === "denied") return <AccessDeniedState permission="payments.read" />;
  if (issues.kind === "error") return <ErrorState reference={issues.failure.requestId} />;
  const meta = issues.meta as PageMeta | undefined;
  const pageLink = (target: number) => `${PATH}?${new URLSearchParams({ ...filters, page: String(target) })}`;
  const canReconcile = hasPermission(session, "payments.reconcile");

  return (
    <>
      <PageHeader
        eyebrow="Payments"
        title="Reconciliation"
        description="Differences between the gateway and our records that need a person: wrong amounts, payments for expired or cancelled bookings, and unknown gateway orders."
      />
      <div className={styles.stack}>
        {canReconcile ? (
          <Card
            title="Check with the gateway"
            description="Asks the gateway about every booking still awaiting payment and applies payments whose notification never arrived, through the same checks as a notification."
          >
            <ActionForm
              action={runReconciliation}
              submitLabel="Run reconciliation"
              variant="secondary"
              fields={[]}
            />
          </Card>
        ) : null}

        <Card title="Issues">
          <form className={styles.filters} method="get">
            <label>
              Status
              <select name="status" defaultValue={status}>
                {options(ISSUE_STATUSES).map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Kind
              <select name="kind" defaultValue={kind}>
                {options(ISSUE_KINDS, "Any").map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit">Filter</button>
          </form>
          {issues.data.length === 0 ? (
            <EmptyState title={status === "OPEN" ? "No open issues" : "No issues"} />
          ) : (
            <ul className={crm.list}>
              {issues.data.map((issue) => (
                <li key={issue.id}>
                  <Badge tone={bookingTone(issue.status)}>{label(issue.status)}</Badge>{" "}
                  <strong>{label(issue.kind)}</strong>
                  {issue.orderReference ? (
                    <span className={styles.mono}> · {issue.orderReference}</span>
                  ) : null}
                  {issue.amountMinor !== null ? ` · ${formatPrice(issue.amountMinor)}` : ""}
                  <div className={crm.muted}>
                    Found {formatDateTime(issue.detectedAt)}
                    {issue.paymentId ? (
                      <>
                        {" "}
                        · <Link href={`/payments/${issue.paymentId}`}>transaction</Link>
                      </>
                    ) : null}
                  </div>
                  <div>{issue.detail}</div>
                  {issue.status === "RESOLVED" ? (
                    <div className={crm.muted}>
                      Resolved {formatDateTime(issue.resolvedAt)} by {issue.resolvedBy?.fullName ?? "—"}:{" "}
                      {issue.resolution}
                    </div>
                  ) : canReconcile ? (
                    <details className={crm.inlineDetails}>
                      <summary>Resolve</summary>
                      <ActionForm
                        action={resolveIssue}
                        submitLabel="Mark resolved"
                        hideOnDone
                        fields={[
                          hidden("id", issue.id),
                          hidden("version", String(issue.version)),
                          hidden("path", PATH),
                          {
                            name: "resolution",
                            label: "What was done",
                            type: "textarea",
                            required: true,
                            hint: "E.g. refunded in the gateway dashboard on a date, with its reference.",
                          },
                        ]}
                      />
                    </details>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
          {meta && meta.totalPages > 1 ? (
            <nav className={styles.pager} aria-label="Pages">
              {page > 1 ? <Link href={pageLink(page - 1)}>Previous</Link> : null}
              <span>
                Page {meta.page} of {meta.totalPages} ({meta.totalItems} issues)
              </span>
              {page < meta.totalPages ? <Link href={pageLink(page + 1)}>Next</Link> : null}
            </nav>
          ) : null}
        </Card>

        <Card
          title="Gateway event log"
          description="The latest verified notifications and reconciliation findings."
        >
          <form className={styles.filters} method="get">
            <input type="hidden" name="status" value={status} />
            <label>
              Outcome
              <select name="outcome" defaultValue={outcome}>
                {options(EVENT_OUTCOMES, "Any").map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit">Filter</button>
          </form>
          {!events.ok ? (
            <ErrorState reference={events.requestId} />
          ) : events.data.length === 0 ? (
            <EmptyState title="No gateway events" />
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">Event</th>
                    <th scope="col">Outcome</th>
                    <th scope="col">Gateway order</th>
                    <th scope="col">Received</th>
                  </tr>
                </thead>
                <tbody>
                  {events.data.map((event) => (
                    <tr key={event.id}>
                      <td>
                        {event.eventType}
                        <div className={`${styles.muted} ${styles.mono}`}>{event.providerEventId}</div>
                      </td>
                      <td>
                        <Badge tone={bookingTone(event.outcome)}>{label(event.outcome)}</Badge>
                        <div className={styles.muted}>
                          {label(event.source)}
                          {event.attempts > 1 ? ` · ${event.attempts} tries` : ""}
                        </div>
                        {event.note ? <div className={styles.muted}>{event.note}</div> : null}
                      </td>
                      <td className={styles.mono}>{event.providerOrderId ?? "—"}</td>
                      <td className={styles.muted}>{formatDateTime(event.receivedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </>
  );
}

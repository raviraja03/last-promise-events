import Link from "next/link";

import { AccessDeniedState, Badge, Card, EmptyState, ErrorState, PageHeader } from "@/components/ui";
import { bookingTone, type PaymentDetail } from "@/lib/api/booking-types";
import { label } from "@/lib/api/crm-types";
import { loadPage } from "@/lib/api/staff-admin";
import { formatDateTime } from "@/lib/api/staff-types";
import { hasPermission, requirePermission } from "@/lib/auth/session";
import { formatPrice } from "@/lib/catalogue-format";

import crm from "@/components/crm/crm.module.css";
import styles from "../../content.module.css";

export const metadata = { title: "Payment" };

export default async function PaymentPage({ params }: PageProps<"/payments/[id]">) {
  const { id } = await params;
  const path = `/payments/${id}`;
  const { session, allowed } = await requirePermission("payments.read", path);
  if (!allowed) return <AccessDeniedState permission="payments.read" />;

  const result = await loadPage<PaymentDetail>(`/admin/payments/${id}`, path);
  if (result.kind === "denied") return <AccessDeniedState permission="payments.read" />;
  if (result.kind === "error") return <ErrorState reference={result.failure.requestId} />;
  const payment = result.data;

  return (
    <>
      <PageHeader
        eyebrow="Payments · Transaction"
        title={payment.providerOrderId}
        description={`Booking ${payment.orderReference} · ${formatPrice(payment.amountMinor)} · ${payment.provider}`}
      />
      <div className={styles.stack}>
        <Card title="Gateway order">
          <div className={styles.badges}>
            <Badge tone={bookingTone(payment.status)}>{label(payment.status)}</Badge>
          </div>
          <dl className={styles.definition}>
            <dt>Booking</dt>
            <dd>
              {hasPermission(session, "bookings.read") ? (
                <Link href={`/bookings/${payment.orderId}`}>{payment.orderReference}</Link>
              ) : (
                payment.orderReference
              )}
            </dd>
            <dt>Amount</dt>
            <dd>{formatPrice(payment.amountMinor)}</dd>
            <dt>Captured payment</dt>
            <dd className={styles.mono}>{payment.providerPaymentId ?? "—"}</dd>
            <dt>Captured</dt>
            <dd>{formatDateTime(payment.capturedAt)}</dd>
            <dt>Created</dt>
            <dd>{formatDateTime(payment.createdAt)}</dd>
          </dl>
        </Card>

        <Card title="Attempts" description="Each try the buyer made. No card or account details are stored.">
          {payment.attempts.length === 0 ? (
            <EmptyState title="No attempts yet" />
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">Gateway payment</th>
                    <th scope="col">Status</th>
                    <th scope="col">Method</th>
                    <th scope="col">Amount</th>
                    <th scope="col">Error</th>
                    <th scope="col">When</th>
                  </tr>
                </thead>
                <tbody>
                  {payment.attempts.map((attempt) => (
                    <tr key={attempt.id}>
                      <td className={styles.mono}>{attempt.providerPaymentId}</td>
                      <td>
                        <Badge tone={bookingTone(attempt.status)}>{label(attempt.status)}</Badge>
                      </td>
                      <td>{label(attempt.method)}</td>
                      <td>{formatPrice(attempt.amountMinor)}</td>
                      <td className={styles.muted}>
                        {attempt.errorCode ? `${attempt.errorCode}: ${attempt.errorDescription ?? ""}` : "—"}
                      </td>
                      <td className={styles.muted}>{formatDateTime(attempt.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card
          title="Gateway events"
          description="Verified notifications and reconciliation findings, in order received."
        >
          {payment.events.length === 0 ? (
            <EmptyState title="No events yet" />
          ) : (
            <ul className={crm.timeline}>
              {payment.events.map((event) => (
                <li key={event.id}>
                  <strong>{event.eventType}</strong>{" "}
                  <Badge tone={bookingTone(event.outcome)}>{label(event.outcome)}</Badge>
                  <div className={crm.muted}>
                    {formatDateTime(event.receivedAt)} · {label(event.source)} ·{" "}
                    <span className={styles.mono}>{event.providerEventId}</span>
                    {event.attempts > 1 ? ` · ${event.attempts} tries` : ""}
                  </div>
                  {event.note ? <div>{event.note}</div> : null}
                </li>
              ))}
            </ul>
          )}
        </Card>

        {payment.issues.length > 0 ? (
          <Card title="Reconciliation issues">
            <ul className={crm.list}>
              {payment.issues.map((issue) => (
                <li key={issue.id}>
                  <Badge tone={bookingTone(issue.status)}>{label(issue.status)}</Badge> {label(issue.kind)}
                  <div className={crm.muted}>{issue.detail}</div>
                  {issue.resolution ? <div>Resolution: {issue.resolution}</div> : null}
                </li>
              ))}
            </ul>
            <p className={crm.muted}>
              <Link href="/payments/reconciliation">Open reconciliation</Link>
            </p>
          </Card>
        ) : null}
      </div>
    </>
  );
}

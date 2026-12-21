import Link from "next/link";

import { AccessDeniedState, Alert, Badge, Card, EmptyState, ErrorState, PageHeader } from "@/components/ui";
import { bookingTone, PAYMENT_STATUSES, type PaymentSummary } from "@/lib/api/booking-types";
import { oneOf, paramReader } from "@/lib/api/crm-form";
import { label, options } from "@/lib/api/crm-types";
import { loadPage } from "@/lib/api/staff-admin";
import { formatDateTime, type PageMeta } from "@/lib/api/staff-types";
import { hasPermission, requirePermission } from "@/lib/auth/session";
import { formatPrice } from "@/lib/catalogue-format";

import styles from "../content.module.css";

export const metadata = { title: "Payments" };

const PATH = "/payments";

export default async function PaymentsPage({ searchParams }: PageProps<"/payments">) {
  const { session, allowed } = await requirePermission("payments.read", PATH);
  if (!allowed) return <AccessDeniedState permission="payments.read" />;

  const text = paramReader(await searchParams);
  const q = text("q");
  const status = oneOf(text("status"), PAYMENT_STATUSES);
  const page = Math.max(1, Number.parseInt(text("page") || "1", 10) || 1);
  const filters = { ...(q ? { q } : {}), ...(status ? { status } : {}) };

  const list = await loadPage<PaymentSummary[]>(
    `/admin/payments?${new URLSearchParams({ ...filters, page: String(page), pageSize: "25" })}`,
    PATH,
  );
  if (list.kind === "denied") return <AccessDeniedState permission="payments.read" />;
  if (list.kind === "error") return <ErrorState reference={list.failure.requestId} />;
  const meta = list.meta as PageMeta | undefined;
  const pageLink = (target: number) => `${PATH}?${new URLSearchParams({ ...filters, page: String(target) })}`;
  const canSeeBookings = hasPermission(session, "bookings.read");

  return (
    <>
      <PageHeader
        eyebrow="Payments"
        title="Transactions"
        description="One gateway order per booking; the buyer may try several times against it. Status changes only on the gateway's verified notifications or on reconciliation with the gateway."
      />
      <div className={styles.stack}>
        <Alert tone="warning">
          Test mode: the payment gateway is not chosen yet (D6). Every transaction here is on the fake
          gateway; no money moves.
        </Alert>
        <Card title="Transactions">
          <form className={styles.filters} method="get">
            <label>
              Search
              <input
                name="q"
                defaultValue={q}
                placeholder="Booking reference or gateway ID"
                maxLength={100}
              />
            </label>
            <label>
              Status
              <select name="status" defaultValue={status}>
                {options(PAYMENT_STATUSES, "Any").map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit">Filter</button>
          </form>
          {list.data.length === 0 ? (
            <EmptyState title="No transactions" />
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">Gateway order</th>
                    <th scope="col">Booking</th>
                    <th scope="col">Status</th>
                    <th scope="col">Amount</th>
                    <th scope="col">Attempts</th>
                    <th scope="col">Created</th>
                  </tr>
                </thead>
                <tbody>
                  {list.data.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <Link href={`/payments/${item.id}`} className={styles.mono}>
                          {item.providerOrderId}
                        </Link>
                        <div className={styles.muted}>{item.provider}</div>
                      </td>
                      <td>
                        {canSeeBookings ? (
                          <Link href={`/bookings/${item.orderId}`} className={styles.mono}>
                            {item.orderReference}
                          </Link>
                        ) : (
                          <span className={styles.mono}>{item.orderReference}</span>
                        )}
                      </td>
                      <td>
                        <Badge tone={bookingTone(item.status)}>{label(item.status)}</Badge>
                      </td>
                      <td>{formatPrice(item.amountMinor)}</td>
                      <td>{item.attemptCount}</td>
                      <td className={styles.muted}>{formatDateTime(item.createdAt)}</td>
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
                Page {meta.page} of {meta.totalPages} ({meta.totalItems} transactions)
              </span>
              {page < meta.totalPages ? <Link href={pageLink(page + 1)}>Next</Link> : null}
            </nav>
          ) : null}
        </Card>
      </div>
    </>
  );
}

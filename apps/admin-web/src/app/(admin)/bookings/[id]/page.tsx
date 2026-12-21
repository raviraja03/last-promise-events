import Link from "next/link";

import { cancelBooking, simulatePayment } from "@/app/actions/bookings";
import { ActionForm } from "@/components/forms/ActionForm";
import { hidden } from "@/components/forms/fields";
import { AccessDeniedState, Alert, Badge, Card, EmptyState, ErrorState, PageHeader } from "@/components/ui";
import { AWAITING, type BookingDetail, bookingTone } from "@/lib/api/booking-types";
import { label } from "@/lib/api/crm-types";
import { loadPage } from "@/lib/api/staff-admin";
import { formatDateTime } from "@/lib/api/staff-types";
import { hasPermission, requirePermission } from "@/lib/auth/session";
import { formatPrice } from "@/lib/catalogue-format";
import { ticketTone } from "@/lib/api/ticket-types";

import crm from "@/components/crm/crm.module.css";
import styles from "../../content.module.css";

export const metadata = { title: "Booking" };

/** The fake gateway's checkout stand-in exists outside production only (apps/api refuses it there too). */
const SIMULATOR = process.env.NODE_ENV !== "production";

export default async function BookingPage({ params }: PageProps<"/bookings/[id]">) {
  const { id } = await params;
  const path = `/bookings/${id}`;
  const { session, allowed } = await requirePermission("bookings.read", path);
  if (!allowed) return <AccessDeniedState permission="bookings.read" />;

  const result = await loadPage<BookingDetail>(`/admin/bookings/${id}`, path);
  if (result.kind === "denied") return <AccessDeniedState permission="bookings.read" />;
  if (result.kind === "error") return <ErrorState reference={result.failure.requestId} />;
  const booking = result.data;

  const awaiting = AWAITING.includes(booking.status);
  const cancellable =
    hasPermission(session, "bookings.manage") &&
    (awaiting || (booking.status === "CONFIRMED" && booking.totalMinor === 0));
  const openPayment = booking.payments?.find(
    (payment) => payment.status === "CREATED" && payment.provider === "fake",
  );
  const canSeePayments = booking.payments !== null && hasPermission(session, "payments.read");

  return (
    <>
      <PageHeader
        eyebrow="Bookings · Booking"
        title={booking.reference}
        description={`${booking.buyerName} · ${booking.event?.title ?? "Event"} · ${formatDateTime(booking.event?.startsAt)}`}
      />
      <div className={styles.columns}>
        <div className={styles.stack}>
          <Card title="Booking">
            <div className={styles.badges}>
              <Badge tone={bookingTone(booking.status)}>{label(booking.status)}</Badge>
              <Badge>{booking.channel === "WEB" ? "Website" : "Staff"}</Badge>
              {booking.pricingProvisional && booking.totalMinor > 0 ? (
                <Badge tone="warning">Provisional total</Badge>
              ) : null}
            </div>
            {booking.status === "PAID_UNFULFILLABLE" ? (
              <Alert tone="danger">
                The buyer paid after their hold expired and the seats were sold to someone else. They must be
                refunded; refunds are not available yet (D11), so this is tracked as a reconciliation issue.
              </Alert>
            ) : null}
            <dl className={styles.definition}>
              <dt>Buyer</dt>
              <dd>
                {booking.buyerName}
                <div className={styles.muted}>
                  {booking.buyerEmail} · {booking.buyerPhone}
                </div>
              </dd>
              <dt>Event</dt>
              <dd>
                {booking.event ? (
                  hasPermission(session, "events.read") ? (
                    <Link href={`/events/${booking.event.id}`}>{booking.event.title}</Link>
                  ) : (
                    booking.event.title
                  )
                ) : (
                  "—"
                )}
              </dd>
              {awaiting ? (
                <>
                  <dt>Seats held until</dt>
                  <dd>{formatDateTime(booking.holdExpiresAt)}</dd>
                </>
              ) : null}
              <dt>Created</dt>
              <dd>
                {formatDateTime(booking.createdAt)}
                {booking.createdByName ? ` by ${booking.createdByName}` : ""}
              </dd>
              {booking.confirmedAt ? (
                <>
                  <dt>Confirmed</dt>
                  <dd>{formatDateTime(booking.confirmedAt)}</dd>
                </>
              ) : null}
              {booking.cancelledAt ? (
                <>
                  <dt>Cancelled</dt>
                  <dd>
                    {formatDateTime(booking.cancelledAt)}
                    {booking.cancelReason ? <div className={styles.muted}>{booking.cancelReason}</div> : null}
                  </dd>
                </>
              ) : null}
              {booking.expiredAt ? (
                <>
                  <dt>Expired</dt>
                  <dd>{formatDateTime(booking.expiredAt)}</dd>
                </>
              ) : null}
            </dl>
          </Card>

          <Card title="Tickets">
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">Ticket type</th>
                    <th scope="col">Unit price</th>
                    <th scope="col">Quantity</th>
                    <th scope="col">Line total</th>
                  </tr>
                </thead>
                <tbody>
                  {booking.items.map((item) => (
                    <tr key={item.ticketTypeId}>
                      <td>
                        {item.ticketTypeName}
                        <div className={styles.muted}>{label(item.ticketKind)}</div>
                      </td>
                      <td className={crm.number}>{formatPrice(item.unitPriceMinor)}</td>
                      <td className={crm.number}>{item.quantity}</td>
                      <td className={crm.number}>{formatPrice(item.lineTotalMinor)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <dl className={styles.definition}>
              <dt>Subtotal</dt>
              <dd>{formatPrice(booking.subtotalMinor)}</dd>
              <dt>Fees</dt>
              <dd>{formatPrice(booking.feeMinor)} (not decided yet)</dd>
              <dt>GST</dt>
              <dd>{formatPrice(booking.taxMinor)} (not decided yet)</dd>
              <dt>Total</dt>
              <dd>{formatPrice(booking.totalMinor)}</dd>
            </dl>
          </Card>

          {booking.tickets ? (
            <Card
              title="Issued tickets"
              description="One ticket per seat, issued when the booking was confirmed. The buyer opens them, with their QR codes, from their booking link."
            >
              {booking.tickets.length === 0 ? (
                <EmptyState
                  title="No tickets yet"
                  description="Tickets are issued when the booking is confirmed."
                />
              ) : (
                <ul className={crm.list}>
                  {booking.tickets.map((ticket) => (
                    <li key={ticket.id}>
                      <Link href={`/tickets/${ticket.id}`} className={styles.mono}>
                        {ticket.number}
                      </Link>{" "}
                      <Badge tone={ticketTone(ticket.status)}>{label(ticket.status)}</Badge>
                      <div className={crm.muted}>{ticket.ticketTypeName}</div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          ) : null}

          <Card
            title="Seat holds"
            description="Seats this booking holds or held. Active holds count against availability."
          >
            <ul className={crm.list}>
              {booking.holds.map((hold) => (
                <li key={hold.ticketTypeId}>
                  {booking.items.find((item) => item.ticketTypeId === hold.ticketTypeId)?.ticketTypeName ??
                    "Ticket"}{" "}
                  × {hold.quantity} ·{" "}
                  <Badge tone={hold.status === "ACTIVE" ? "warning" : "neutral"}>{label(hold.status)}</Badge>
                  <div className={crm.muted}>
                    Expires {formatDateTime(hold.expiresAt)}
                    {hold.closedAt ? ` · closed ${formatDateTime(hold.closedAt)}` : ""}
                  </div>
                </li>
              ))}
            </ul>
          </Card>

          {canSeePayments ? (
            <Card title="Payments" description="From the gateway's verified notifications only.">
              {booking.payments && booking.payments.length > 0 ? (
                <ul className={crm.list}>
                  {booking.payments.map((payment) => (
                    <li key={payment.id}>
                      <Link href={`/payments/${payment.id}`} className={styles.mono}>
                        {payment.providerOrderId}
                      </Link>{" "}
                      <Badge tone={bookingTone(payment.status)}>{label(payment.status)}</Badge>
                      <div className={crm.muted}>
                        {formatPrice(payment.amountMinor)} · {payment.attempts.length} attempt(s)
                        {payment.capturedAt ? ` · captured ${formatDateTime(payment.capturedAt)}` : ""}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState
                  title="No payment yet"
                  description="The gateway order is created when the buyer checks out."
                />
              )}
            </Card>
          ) : null}
        </div>

        <div className={styles.stack}>
          {cancellable ? (
            <Card
              title="Cancel booking"
              description={
                awaiting
                  ? "Releases the held seats at once. If the buyer pays afterwards, the payment is flagged for a refund."
                  : "Returns the complimentary seats to sale and cancels their tickets. Refused once any ticket has been used at the gate."
              }
            >
              <ActionForm
                action={cancelBooking}
                submitLabel="Cancel booking"
                variant="danger"
                confirmMessage="Cancel this booking and release its seats?"
                fields={[
                  hidden("id", booking.id),
                  hidden("version", String(booking.version)),
                  {
                    name: "reason",
                    label: "Reason",
                    type: "textarea",
                    required: true,
                    hint: "Recorded in the history (5 to 500 characters).",
                  },
                ]}
              />
            </Card>
          ) : booking.status === "CONFIRMED" &&
            booking.totalMinor > 0 &&
            hasPermission(session, "bookings.manage") ? (
            <Card title="Cancel booking">
              <p className={crm.muted}>
                Paid bookings need a refund to cancel. Refunds are not available yet (D11).
              </p>
            </Card>
          ) : null}

          {SIMULATOR && awaiting && openPayment ? (
            <Card
              title="Fake gateway (development)"
              description="Plays the buyer's payment on the test gateway. The result still arrives as a signed webhook, exactly like a real one."
            >
              <ActionForm
                action={simulatePayment}
                submitLabel="Simulate payment"
                variant="secondary"
                fields={[
                  hidden("providerOrderId", openPayment.providerOrderId),
                  hidden("path", path),
                  {
                    name: "outcome",
                    label: "Outcome",
                    type: "select",
                    options: [
                      { value: "captured", label: "Payment succeeds" },
                      { value: "failed", label: "Payment fails" },
                    ],
                  },
                  {
                    name: "deliver",
                    label: "Webhook",
                    type: "select",
                    options: [
                      { value: "true", label: "Delivered" },
                      { value: "false", label: "Lost (find it with reconciliation)" },
                    ],
                  },
                ]}
              />
            </Card>
          ) : null}

          <Card title="History">
            <ul className={crm.timeline}>
              {booking.history.map((row, index) => (
                <li key={`${row.createdAt}-${index}`}>
                  <strong>{label(row.toStatus)}</strong>
                  {row.fromStatus ? <span className={crm.muted}> from {label(row.fromStatus)}</span> : null}
                  <div className={crm.muted}>
                    {formatDateTime(row.createdAt)} ·{" "}
                    {row.actorType === "STAFF" ? (row.actorName ?? "Staff") : label(row.actorType)}
                  </div>
                  {row.reason ? <div>{row.reason}</div> : null}
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}

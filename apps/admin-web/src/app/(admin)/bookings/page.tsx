import { randomUUID } from "node:crypto";

import Link from "next/link";

import { createBooking, expireHolds } from "@/app/actions/bookings";
import { ActionForm } from "@/components/forms/ActionForm";
import { type FormField, hidden } from "@/components/forms/fields";
import { AccessDeniedState, Alert, Badge, Card, EmptyState, ErrorState, PageHeader } from "@/components/ui";
import {
  BOOKING_CHANNELS,
  BOOKING_STATUSES,
  type BookableEvent,
  bookingTone,
  type BookingSummary,
  MAX_TICKETS_PER_BOOKING,
} from "@/lib/api/booking-types";
import { oneOf, paramReader } from "@/lib/api/crm-form";
import { label, options } from "@/lib/api/crm-types";
import { loadPage, staffApi } from "@/lib/api/staff-admin";
import { formatDateTime, type PageMeta } from "@/lib/api/staff-types";
import { hasPermission, requirePermission } from "@/lib/auth/session";
import { formatPrice } from "@/lib/catalogue-format";

import styles from "../content.module.css";

export const metadata = { title: "Bookings" };

const PATH = "/bookings";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One key per rendered form: a double submit replays the same booking (outside the component body). */
const newIdempotencyKey = () => randomUUID();

function ticketFields(event: BookableEvent): FormField[] {
  return event.ticketTypes.map((type) => ({
    name: `qty_${type.id}`,
    label: `${type.name} (${formatPrice(type.priceMinor)})`,
    inputMode: "numeric" as const,
    placeholder: "0",
    hint:
      type.available > 0
        ? `${type.available} left · ${type.minPerOrder} to ${type.maxPerOrder} per booking${type.kind === "COMPLIMENTARY" ? " · complimentary (bookings.manage)" : ""}`
        : "Sold out",
  }));
}

export default async function BookingsPage({ searchParams }: PageProps<"/bookings">) {
  const { session, allowed } = await requirePermission("bookings.read", PATH);
  if (!allowed) return <AccessDeniedState permission="bookings.read" />;

  const text = paramReader(await searchParams);
  const q = text("q");
  const status = oneOf(text("status"), BOOKING_STATUSES);
  const channel = oneOf(text("channel"), BOOKING_CHANNELS);
  const book = UUID.test(text("book")) ? text("book") : "";
  const page = Math.max(1, Number.parseInt(text("page") || "1", 10) || 1);
  const filters = {
    ...(q ? { q } : {}),
    ...(status ? { status } : {}),
    ...(channel ? { channel } : {}),
  };
  const canCreate = hasPermission(session, "bookings.create");
  const canManage = hasPermission(session, "bookings.manage");

  const [list, bookable] = await Promise.all([
    loadPage<BookingSummary[]>(
      `/admin/bookings?${new URLSearchParams({ ...filters, page: String(page), pageSize: "25" })}`,
      PATH,
    ),
    canCreate ? staffApi<BookableEvent[]>("/admin/bookings/bookable-events") : null,
  ]);
  if (list.kind === "denied") return <AccessDeniedState permission="bookings.read" />;
  if (list.kind === "error") return <ErrorState reference={list.failure.requestId} />;
  const meta = list.meta as PageMeta | undefined;
  const pageLink = (target: number) => `${PATH}?${new URLSearchParams({ ...filters, page: String(target) })}`;
  const events = bookable?.ok ? bookable.data : [];
  const chosen = events.find((event) => event.id === book);

  return (
    <>
      <PageHeader
        eyebrow="Bookings"
        title="Ticket bookings"
        description="Website and staff bookings. A booking holds its seats for a few minutes while the buyer pays; only the payment gateway's verified notification confirms it."
      />
      <div className={styles.stack}>
        <Alert tone="warning">
          Test mode: payments go through a fake gateway, and totals are base ticket prices only. Fees and GST
          are not decided yet (D11), so every total is marked provisional.
        </Alert>
        <Card title="Bookings">
          <form className={styles.filters} method="get">
            <label>
              Search
              <input name="q" defaultValue={q} placeholder="Reference, name, e-mail, phone" maxLength={100} />
            </label>
            <label>
              Status
              <select name="status" defaultValue={status}>
                {options(BOOKING_STATUSES, "Any").map((o) => (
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
                <option value="WEB">Website</option>
                <option value="STAFF">Staff</option>
              </select>
            </label>
            <button type="submit">Filter</button>
          </form>
          {list.data.length === 0 ? (
            <EmptyState
              title="No bookings"
              description={Object.keys(filters).length ? "No booking matches these filters." : undefined}
            />
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">Booking</th>
                    <th scope="col">Status</th>
                    <th scope="col">Event</th>
                    <th scope="col">Tickets</th>
                    <th scope="col">Total</th>
                    <th scope="col">Created</th>
                  </tr>
                </thead>
                <tbody>
                  {list.data.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <Link href={`/bookings/${item.id}`} className={styles.mono}>
                          {item.reference}
                        </Link>
                        <div className={styles.muted}>
                          {item.buyerName} · {item.channel === "WEB" ? "Website" : "Staff"}
                        </div>
                      </td>
                      <td>
                        <Badge tone={bookingTone(item.status)}>{label(item.status)}</Badge>
                        {item.holdExpiresAt &&
                        (item.status === "PENDING_PAYMENT" || item.status === "PAYMENT_FAILED") ? (
                          <div className={styles.muted}>Hold until {formatDateTime(item.holdExpiresAt)}</div>
                        ) : null}
                      </td>
                      <td>
                        {item.event?.title ?? "—"}
                        <div className={styles.muted}>{formatDateTime(item.event?.startsAt)}</div>
                      </td>
                      <td>{item.ticketCount}</td>
                      <td>
                        {formatPrice(item.totalMinor)}
                        {item.pricingProvisional && item.totalMinor > 0 ? (
                          <div className={styles.muted}>Provisional</div>
                        ) : null}
                      </td>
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
                Page {meta.page} of {meta.totalPages} ({meta.totalItems} bookings)
              </span>
              {page < meta.totalPages ? <Link href={pageLink(page + 1)}>Next</Link> : null}
            </nav>
          ) : null}
        </Card>

        {canCreate ? (
          <Card
            title="Book on a buyer's behalf"
            description={`For phone and walk-in buyers. The same rules as the website apply: seats are held while the buyer pays, at most ${MAX_TICKETS_PER_BOOKING} tickets per booking, one open booking per buyer per event.`}
          >
            {events.length === 0 ? (
              <EmptyState
                title="No events on sale"
                description="Only published, upcoming events in your scope can be booked."
              />
            ) : (
              <form className={styles.filters} method="get">
                <label>
                  Event
                  <select name="book" defaultValue={book}>
                    <option value="">Choose an event</option>
                    {events.map((event) => (
                      <option key={event.id} value={event.id}>
                        {event.title} · {formatDateTime(event.startsAt)}
                      </option>
                    ))}
                  </select>
                </label>
                <button type="submit">Choose</button>
              </form>
            )}
            {chosen ? (
              chosen.ticketTypes.length === 0 ? (
                <EmptyState title="No ticket types on sale for this event" />
              ) : (
                <ActionForm
                  action={createBooking}
                  submitLabel="Hold seats and create booking"
                  layout="grid"
                  fields={[
                    hidden("eventId", chosen.id),
                    hidden("idempotencyKey", newIdempotencyKey()),
                    { name: "buyerName", label: "Buyer name", required: true, maxLength: 160 },
                    { name: "buyerEmail", label: "E-mail", type: "email", required: true, maxLength: 320 },
                    {
                      name: "buyerPhone",
                      label: "Phone",
                      required: true,
                      maxLength: 20,
                      hint: "With country code, e.g. +91 98765 43210.",
                    },
                    ...ticketFields(chosen),
                  ]}
                />
              )
            ) : null}
          </Card>
        ) : null}

        {canManage ? (
          <Card
            title="Overdue holds"
            description="Holds that ran out are released automatically every minute. Run it now if you need the seats back at once."
          >
            <ActionForm
              action={expireHolds}
              submitLabel="Expire overdue holds now"
              variant="secondary"
              fields={[]}
            />
          </Card>
        ) : null}
      </div>
    </>
  );
}

import Link from "next/link";

import { AccessDeniedState, Badge, Card, EmptyState, ErrorState, PageHeader } from "@/components/ui";
import { oneOf, paramReader } from "@/lib/api/crm-form";
import { label, options } from "@/lib/api/crm-types";
import { loadPage } from "@/lib/api/staff-admin";
import { formatDateTime, type PageMeta } from "@/lib/api/staff-types";
import { TICKET_STATUSES, type TicketSummary, ticketTone } from "@/lib/api/ticket-types";
import { requirePermission } from "@/lib/auth/session";

import styles from "../content.module.css";

export const metadata = { title: "Issued tickets" };

const PATH = "/tickets";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function TicketsPage({ searchParams }: PageProps<"/tickets">) {
  const { allowed } = await requirePermission("tickets.read", PATH);
  if (!allowed) return <AccessDeniedState permission="tickets.read" />;

  const text = paramReader(await searchParams);
  const q = text("q");
  const status = oneOf(text("status"), TICKET_STATUSES);
  const eventId = UUID.test(text("eventId")) ? text("eventId") : "";
  const page = Math.max(1, Number.parseInt(text("page") || "1", 10) || 1);
  const filters = {
    ...(q ? { q } : {}),
    ...(status ? { status } : {}),
    ...(eventId ? { eventId } : {}),
  };

  const list = await loadPage<TicketSummary[]>(
    `/admin/tickets?${new URLSearchParams({ ...filters, page: String(page), pageSize: "50" })}`,
    PATH,
  );
  if (list.kind === "denied") return <AccessDeniedState permission="tickets.read" />;
  if (list.kind === "error") return <ErrorState reference={list.failure.requestId} />;
  const meta = list.meta as PageMeta | undefined;
  const pageLink = (target: number) => `${PATH}?${new URLSearchParams({ ...filters, page: String(target) })}`;

  return (
    <>
      <PageHeader
        eyebrow="Tickets"
        title="Issued tickets"
        description="One ticket per seat, issued when a booking is confirmed. Tickets carry the buyer's name and cannot be transferred."
      />
      <Card title="Tickets">
        <form className={styles.filters} method="get">
          {eventId ? <input type="hidden" name="eventId" value={eventId} /> : null}
          <label>
            Search
            <input
              name="q"
              defaultValue={q}
              placeholder="Ticket number, booking reference, name"
              maxLength={100}
            />
          </label>
          <label>
            Status
            <select name="status" defaultValue={status}>
              {options(TICKET_STATUSES, "Any").map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <button type="submit">Filter</button>
          {eventId ? <Link href={PATH}>All events</Link> : null}
        </form>
        {list.data.length === 0 ? (
          <EmptyState
            title="No tickets"
            description={Object.keys(filters).length ? "No ticket matches these filters." : undefined}
          />
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Ticket</th>
                  <th scope="col">Status</th>
                  <th scope="col">Event</th>
                  <th scope="col">Ticket type</th>
                  <th scope="col">Issued</th>
                </tr>
              </thead>
              <tbody>
                {list.data.map((ticket) => (
                  <tr key={ticket.id}>
                    <td>
                      <Link href={`/tickets/${ticket.id}`} className={styles.mono}>
                        {ticket.number}
                      </Link>
                      <div className={styles.muted}>{ticket.holderName}</div>
                    </td>
                    <td>
                      <Badge tone={ticketTone(ticket.status)}>{label(ticket.status)}</Badge>
                      {ticket.checkedInAt ? (
                        <div className={styles.muted}>{formatDateTime(ticket.checkedInAt)}</div>
                      ) : null}
                    </td>
                    <td>
                      <Link href={`${PATH}?eventId=${ticket.eventId}`}>{ticket.event?.title ?? "Event"}</Link>
                      <div className={styles.muted}>{formatDateTime(ticket.event?.startsAt)}</div>
                    </td>
                    <td>{ticket.ticketTypeName}</td>
                    <td className={styles.muted}>{formatDateTime(ticket.issuedAt)}</td>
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
              Page {meta.page} of {meta.totalPages} ({meta.totalItems} tickets)
            </span>
            {page < meta.totalPages ? <Link href={pageLink(page + 1)}>Next</Link> : null}
          </nav>
        ) : null}
      </Card>
    </>
  );
}

import Link from "next/link";

import { cancelTicket, reissueTicket, undoCheckIn } from "@/app/actions/tickets";
import { ActionForm } from "@/components/forms/ActionForm";
import { type FormField, hidden } from "@/components/forms/fields";
import {
  AccessDeniedState,
  Badge,
  ButtonLink,
  Card,
  EmptyState,
  ErrorState,
  PageHeader,
} from "@/components/ui";
import { label } from "@/lib/api/crm-types";
import { loadPage } from "@/lib/api/staff-admin";
import { formatDateTime } from "@/lib/api/staff-types";
import { checkInTone, type TicketDetail, ticketTone } from "@/lib/api/ticket-types";
import { hasPermission, requirePermission } from "@/lib/auth/session";

import crm from "@/components/crm/crm.module.css";
import styles from "../../content.module.css";

export const metadata = { title: "Ticket" };

const reasonField = (hint: string): FormField => ({
  name: "reason",
  label: "Reason",
  type: "textarea",
  required: true,
  hint: `${hint} Recorded in the audit trail (5 to 500 characters).`,
});

export default async function TicketPage({ params }: PageProps<"/tickets/[id]">) {
  const { id } = await params;
  const path = `/tickets/${id}`;
  const { session, allowed } = await requirePermission("tickets.read", path);
  if (!allowed) return <AccessDeniedState permission="tickets.read" />;

  const result = await loadPage<TicketDetail>(`/admin/tickets/${id}`, path);
  if (result.kind === "denied") return <AccessDeniedState permission="tickets.read" />;
  if (result.kind === "error") return <ErrorState reference={result.failure.requestId} />;
  const ticket = result.data;

  // UX only: apps/api checks each permission and the event scope again.
  const valid = ticket.status === "VALID";
  const canCancel = valid && hasPermission(session, "tickets.cancel");
  const canShowQr = ticket.status !== "CANCELLED" && hasPermission(session, "tickets.qr.view");
  const canUndo = ticket.status === "CHECKED_IN" && hasPermission(session, "checkin.undo");
  const admission = ticket.checkIns.find((entry) => entry.result === "ADMITTED" && !entry.undoneAt);

  return (
    <>
      <PageHeader
        eyebrow="Tickets · Ticket"
        title={ticket.number}
        description={`${ticket.holderName} · ${ticket.event?.title ?? "Event"} · ${formatDateTime(ticket.event?.startsAt)}`}
        actions={
          canShowQr ? (
            <ButtonLink href={`${path}/qr`} variant="secondary">
              Show QR code
            </ButtonLink>
          ) : undefined
        }
      />
      <div className={styles.columns}>
        <div className={styles.stack}>
          <Card title="Ticket">
            <div className={styles.badges}>
              <Badge tone={ticketTone(ticket.status)}>{label(ticket.status)}</Badge>
              {ticket.reissued ? <Badge>Reissued</Badge> : null}
            </div>
            <dl className={styles.definition}>
              <dt>Holder</dt>
              <dd>{ticket.holderName}</dd>
              <dt>Ticket type</dt>
              <dd>{ticket.ticketTypeName}</dd>
              <dt>Event</dt>
              <dd>
                {ticket.event ? (
                  hasPermission(session, "events.read") ? (
                    <Link href={`/events/${ticket.event.id}`}>{ticket.event.title}</Link>
                  ) : (
                    ticket.event.title
                  )
                ) : (
                  "—"
                )}
              </dd>
              <dt>Booking</dt>
              <dd>
                {hasPermission(session, "bookings.read") ? (
                  <Link href={`/bookings/${ticket.orderId}`} className={styles.mono}>
                    {ticket.orderReference}
                  </Link>
                ) : (
                  <span className={styles.mono}>{ticket.orderReference}</span>
                )}
              </dd>
              <dt>Issued</dt>
              <dd>{formatDateTime(ticket.issuedAt)}</dd>
              {ticket.checkedInAt ? (
                <>
                  <dt>Checked in</dt>
                  <dd>
                    {formatDateTime(ticket.checkedInAt)}
                    {ticket.checkedInByName ? ` by ${ticket.checkedInByName}` : ""}
                  </dd>
                </>
              ) : null}
              {ticket.cancelledAt ? (
                <>
                  <dt>Cancelled</dt>
                  <dd>
                    {formatDateTime(ticket.cancelledAt)}
                    {ticket.cancelledByName ? ` by ${ticket.cancelledByName}` : ""}
                    {ticket.cancelReason ? <div className={styles.muted}>{ticket.cancelReason}</div> : null}
                  </dd>
                </>
              ) : null}
            </dl>
          </Card>

          <Card
            title="Check-in history"
            description="Every scan of this ticket at its own event, admitted or refused."
          >
            {ticket.checkIns.length === 0 ? (
              <EmptyState title="Not scanned yet" />
            ) : (
              <ul className={crm.timeline}>
                {ticket.checkIns.map((entry) => (
                  <li key={entry.id}>
                    <Badge tone={checkInTone(entry.result)}>{label(entry.result)}</Badge>{" "}
                    <span className={crm.muted}>
                      {entry.method === "MANUAL" ? "typed number" : "QR scan"}
                    </span>
                    <div className={crm.muted}>
                      {formatDateTime(entry.createdAt)} · {entry.staffName ?? "Staff"}
                    </div>
                    {entry.undoneAt ? (
                      <div>
                        Undone {formatDateTime(entry.undoneAt)}
                        {entry.undoneByName ? ` by ${entry.undoneByName}` : ""}: {entry.undoReason}
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className={styles.stack}>
          {canUndo && admission ? (
            <Card
              title="Undo admission"
              description="For a guest admitted by mistake (for example the wrong ticket was scanned). The ticket becomes valid again."
            >
              <ActionForm
                action={undoCheckIn}
                submitLabel="Undo admission"
                variant="danger"
                confirmMessage="Undo this admission? The ticket can then be scanned again."
                fields={[hidden("id", admission.id), hidden("path", path), reasonField("What went wrong.")]}
              />
            </Card>
          ) : null}
          {canCancel ? (
            <>
              <Card
                title="Reissue QR code"
                description="For a lost or shared code: the ticket gets a new QR code and the old one stops working at once. The buyer's booking link shows the new code."
              >
                <ActionForm
                  action={reissueTicket}
                  submitLabel="Reissue QR code"
                  variant="secondary"
                  confirmMessage="Reissue this ticket? Its current QR code stops working at once."
                  fields={[
                    hidden("id", ticket.id),
                    hidden("version", String(ticket.version)),
                    reasonField("Why the old code must stop working."),
                  ]}
                />
              </Card>
              <Card
                title="Cancel ticket"
                description="The ticket stops admitting anyone. No money moves and the seat is not put back on sale (refunds are not available yet, D11)."
              >
                <ActionForm
                  action={cancelTicket}
                  submitLabel="Cancel ticket"
                  variant="danger"
                  confirmMessage="Cancel this ticket? This cannot be undone."
                  fields={[
                    hidden("id", ticket.id),
                    hidden("version", String(ticket.version)),
                    reasonField("Why the ticket is cancelled."),
                  ]}
                />
              </Card>
            </>
          ) : null}
        </div>
      </div>
    </>
  );
}

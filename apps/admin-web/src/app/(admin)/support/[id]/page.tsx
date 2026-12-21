import Link from "next/link";

import {
  addInternalNote,
  assignTicket,
  closeTicket,
  escalateTicket,
  reopenTicket,
  replyToCustomer,
  resolveTicket,
  setTicketPriority,
  setTicketStatus,
} from "@/app/actions/support";
import { ActionForm } from "@/components/forms/ActionForm";
import { type FormField, hidden } from "@/components/forms/fields";
import { AccessDeniedState, Badge, Card, EmptyState, ErrorState, PageHeader } from "@/components/ui";
import { label, options, type StaffOption } from "@/lib/api/crm-types";
import { CHANNEL_LABELS as MESSAGE_CHANNELS, messageTone } from "@/lib/api/notification-types";
import { loadPage, staffApi } from "@/lib/api/staff-admin";
import { formatDateTime } from "@/lib/api/staff-types";
import {
  CHANNEL_LABELS,
  isOpenStatus,
  MESSAGE_KIND_LABELS,
  priorityTone,
  SETTABLE_STATUSES,
  SUPPORT_PRIORITIES,
  type SupportDetail,
  supportStatusTone,
} from "@/lib/api/support-types";
import { hasPermission, requirePermission } from "@/lib/auth/session";

import crm from "@/components/crm/crm.module.css";
import styles from "../../content.module.css";

export const metadata = { title: "Support ticket" };

const HISTORY_LABELS: Record<string, string> = {
  CREATED: "Created",
  STATUS: "Status",
  PRIORITY: "Priority",
  ASSIGNED: "Assigned",
  ESCALATED: "Escalated to level",
};

export default async function SupportTicketPage({ params }: PageProps<"/support/[id]">) {
  const { id } = await params;
  const path = `/support/${id}`;
  const { session, allowed } = await requirePermission("support.tickets.read", path);
  if (!allowed) return <AccessDeniedState permission="support.tickets.read" />;

  const result = await loadPage<SupportDetail>(`/admin/support/tickets/${id}`, path);
  if (result.kind === "denied") return <AccessDeniedState permission="support.tickets.read" />;
  if (result.kind === "error") return <ErrorState reference={result.failure.requestId} />;
  const { ticket, messages, history, communications } = result.data;

  // UX only: apps/api checks each permission and the ticket's scope (assigned to me, recorded by me).
  const open = isOpenStatus(ticket.status);
  const canReply = hasPermission(session, "support.tickets.reply");
  const canManage = hasPermission(session, "support.tickets.manage");
  const canEscalate = open && hasPermission(session, "support.tickets.escalate");
  const staff =
    (canManage && open) || canEscalate ? await staffApi<StaffOption[]>("/admin/support/assignees") : null;
  const people = staff?.ok ? staff.data : [];
  const names = new Map(people.map((person) => [person.id, person.fullName]));
  const base = [hidden("id", ticket.id), hidden("version", String(ticket.version))];
  const nameOf = (value: string | null) => (value ? (names.get(value) ?? "a staff member") : "nobody");
  const reason = (hint: string): FormField => ({
    name: "reason",
    label: "Reason",
    type: "textarea",
    required: true,
    maxLength: 500,
    hint,
  });

  return (
    <>
      <PageHeader
        eyebrow={`Support · ${ticket.number}`}
        title={ticket.subject}
        description={`${ticket.customer.name} · ${label(ticket.category)} · via ${CHANNEL_LABELS[ticket.channel] ?? ticket.channel} · ${formatDateTime(ticket.createdAt)}`}
      />
      <div className={styles.columns}>
        <div className={styles.stack}>
          <Card
            title="Conversation"
            description="Customer messages, replies e-mailed to them, and internal notes (staff only)."
          >
            {messages.length === 0 ? (
              <EmptyState title="No messages" />
            ) : (
              <ul className={crm.timeline}>
                {messages.map((message) => (
                  <li key={message.id}>
                    <Badge
                      tone={
                        message.kind === "INTERNAL_NOTE"
                          ? "neutral"
                          : message.kind === "PUBLIC_REPLY"
                            ? "accent"
                            : "warning"
                      }
                    >
                      {MESSAGE_KIND_LABELS[message.kind]}
                    </Badge>{" "}
                    <span className={crm.muted}>
                      {message.author?.fullName ??
                        (message.kind === "CUSTOMER_MESSAGE" ? ticket.customer.name : "Staff")}{" "}
                      · {formatDateTime(message.createdAt)}
                    </span>
                    <div className={crm.preLine}>{message.body}</div>
                    {message.notificationMessageId && hasPermission(session, "notifications.logs.read") ? (
                      <Link href={`/notifications/${message.notificationMessageId}`} className={crm.muted}>
                        E-mail delivery
                      </Link>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {canReply && open ? (
            <Card
              title="Reply to the customer"
              description={
                ticket.customer.email
                  ? "E-mailed to the customer and shown on their ticket page. The ticket then waits on them."
                  : "This customer has no e-mail address: the reply is shown on their ticket page only. Call them if needed."
              }
            >
              <ActionForm
                action={replyToCustomer}
                submitLabel="Send reply"
                fields={[
                  ...base,
                  {
                    name: "body",
                    label: "Reply",
                    type: "textarea",
                    rows: 6,
                    required: true,
                    maxLength: 5000,
                    hint: "Never include passwords, card details or one-time codes.",
                  },
                ]}
              />
            </Card>
          ) : null}
          {canReply ? (
            <Card
              title="Internal note"
              description="Visible to staff who can open this ticket; never sent to the customer."
            >
              <ActionForm
                action={addInternalNote}
                submitLabel="Add note"
                variant="secondary"
                fields={[
                  hidden("id", ticket.id),
                  { name: "body", label: "Note", type: "textarea", rows: 4, required: true, maxLength: 5000 },
                ]}
              />
            </Card>
          ) : null}

          <Card title="History">
            <ul className={crm.timeline}>
              {history.map((entry) => (
                <li key={entry.id}>
                  <strong>{HISTORY_LABELS[entry.action] ?? entry.action}</strong>{" "}
                  {entry.action === "ASSIGNED"
                    ? `to ${entry.toValue === ticket.assignee?.id ? (ticket.assignee.fullName ?? nameOf(entry.toValue)) : nameOf(entry.toValue)}`
                    : entry.action === "CREATED"
                      ? label(entry.toValue)
                      : `${label(entry.fromValue)} → ${label(entry.toValue)}`}
                  <div className={crm.muted}>
                    {entry.actor?.fullName ?? (entry.actorType === "CUSTOMER" ? "Customer" : "System")} ·{" "}
                    {formatDateTime(entry.createdAt)}
                  </div>
                  {entry.reason ? <div className={crm.preLine}>{entry.reason}</div> : null}
                </li>
              ))}
            </ul>
          </Card>

          <Card
            title="Messages sent about this ticket"
            description="Acknowledgements, replies, resolutions and escalation alerts. Addresses are masked."
          >
            {communications.length === 0 ? (
              <EmptyState title="None yet" />
            ) : (
              <ul className={crm.list}>
                {communications.map((message) => (
                  <li key={message.id}>
                    <Badge tone={messageTone(message.status)}>{label(message.status)}</Badge>{" "}
                    {hasPermission(session, "notifications.logs.read") ? (
                      <Link href={`/notifications/${message.id}`}>{message.templateName}</Link>
                    ) : (
                      message.templateName
                    )}
                    <div className={crm.muted}>
                      {MESSAGE_CHANNELS[message.channel]} to {message.recipient} ·{" "}
                      {formatDateTime(message.createdAt)}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className={styles.stack}>
          <Card title="Ticket">
            <div className={styles.badges}>
              <Badge tone={supportStatusTone(ticket.status)}>{label(ticket.status)}</Badge>
              <Badge tone={priorityTone(ticket.priority)}>{label(ticket.priority)}</Badge>
              {ticket.escalation.level > 0 ? (
                <Badge tone="danger">Escalated {ticket.escalation.level}</Badge>
              ) : null}
            </div>
            <dl className={styles.definition}>
              <dt>Number</dt>
              <dd className={styles.mono}>{ticket.number}</dd>
              <dt>Customer</dt>
              <dd>
                {ticket.customer.name}
                {ticket.customer.email ? <div>{ticket.customer.email}</div> : null}
                {ticket.customer.phone ? <div>{ticket.customer.phone}</div> : null}
              </dd>
              {ticket.orderReference ? (
                <>
                  <dt>Booking</dt>
                  <dd>
                    {hasPermission(session, "bookings.read") && ticket.orderId ? (
                      <Link href={`/bookings/${ticket.orderId}`} className={styles.mono}>
                        {ticket.orderReference}
                      </Link>
                    ) : (
                      <span className={styles.mono}>{ticket.orderReference}</span>
                    )}
                  </dd>
                </>
              ) : null}
              <dt>Assigned to</dt>
              <dd>{ticket.assignee?.fullName ?? "Unassigned"}</dd>
              {ticket.createdBy ? (
                <>
                  <dt>Recorded by</dt>
                  <dd>{ticket.createdBy.fullName ?? "Staff"}</dd>
                </>
              ) : null}
              {ticket.escalation.level > 0 ? (
                <>
                  <dt>Escalation</dt>
                  <dd>
                    Level {ticket.escalation.level} · {formatDateTime(ticket.escalation.escalatedAt)}
                    {ticket.escalation.escalatedBy?.fullName
                      ? ` by ${ticket.escalation.escalatedBy.fullName}`
                      : ""}
                    {ticket.escalation.reason ? (
                      <div className={crm.preLine}>{ticket.escalation.reason}</div>
                    ) : null}
                  </dd>
                </>
              ) : null}
              <dt>First response</dt>
              <dd>{formatDateTime(ticket.firstResponseAt)}</dd>
              <dt>Last from customer</dt>
              <dd>{formatDateTime(ticket.lastCustomerMessageAt)}</dd>
              {ticket.resolvedAt ? (
                <>
                  <dt>Resolved</dt>
                  <dd>
                    {formatDateTime(ticket.resolvedAt)}
                    {ticket.resolution ? <div className={crm.preLine}>{ticket.resolution}</div> : null}
                  </dd>
                </>
              ) : null}
              {ticket.closedAt ? (
                <>
                  <dt>Closed</dt>
                  <dd>{formatDateTime(ticket.closedAt)}</dd>
                </>
              ) : null}
            </dl>
          </Card>

          {canManage && open ? (
            <>
              <Card title="Assign">
                <ActionForm
                  action={assignTicket}
                  submitLabel="Save assignment"
                  variant="secondary"
                  fields={[
                    ...base,
                    {
                      name: "assigneeId",
                      label: "Assigned to",
                      type: "select",
                      defaultValue: ticket.assignee?.id ?? "",
                      options: [
                        { value: "", label: "Unassigned" },
                        ...people.map((person) => ({ value: person.id, label: person.fullName })),
                      ],
                    },
                  ]}
                />
              </Card>
              <Card title="Status and priority">
                <ActionForm
                  action={setTicketStatus}
                  submitLabel="Set status"
                  variant="secondary"
                  fields={[
                    ...base,
                    {
                      name: "status",
                      label: "Status",
                      type: "select",
                      defaultValue: ticket.status === "NEW" ? "OPEN" : ticket.status,
                      options: options(SETTABLE_STATUSES),
                    },
                  ]}
                />
                <ActionForm
                  action={setTicketPriority}
                  submitLabel="Set priority"
                  variant="secondary"
                  fields={[
                    ...base,
                    {
                      name: "priority",
                      label: "Priority",
                      type: "select",
                      defaultValue: ticket.priority,
                      options: options(SUPPORT_PRIORITIES),
                    },
                    { name: "reason", label: "Why (optional)", maxLength: 500 },
                  ]}
                />
              </Card>
            </>
          ) : null}

          {canEscalate ? (
            <Card
              title="Escalate to a supervisor"
              description="Raises the escalation level, assigns the ticket to the supervisor and e-mails them. No automatic timers (SLA targets are not set yet)."
            >
              <ActionForm
                action={escalateTicket}
                submitLabel="Escalate"
                variant="danger"
                confirmMessage="Escalate this ticket? It is reassigned to the supervisor."
                fields={[
                  ...base,
                  {
                    name: "toStaffId",
                    label: "Supervisor",
                    type: "select",
                    required: true,
                    options: [
                      { value: "", label: "Choose…" },
                      ...people
                        .filter((person) => person.id !== session.user.id)
                        .map((person) => ({ value: person.id, label: person.fullName })),
                    ],
                  },
                  reason(
                    "What the supervisor needs to know (5 to 500 characters). Included in their e-mail.",
                  ),
                ]}
              />
            </Card>
          ) : null}

          {canManage && open ? (
            <Card
              title="Resolve"
              description="The customer is e-mailed the resolution. They can still write back, which reopens it."
            >
              <ActionForm
                action={resolveTicket}
                submitLabel="Resolve"
                fields={[
                  ...base,
                  {
                    name: "resolution",
                    label: "Resolution",
                    type: "textarea",
                    rows: 4,
                    required: true,
                    maxLength: 2000,
                    hint: "What was done, in words the customer understands.",
                  },
                ]}
              />
            </Card>
          ) : null}
          {canManage && ticket.status === "RESOLVED" ? (
            <Card title="Close" description="After closing, the customer can no longer write to this ticket.">
              <ActionForm action={closeTicket} submitLabel="Close ticket" variant="secondary" fields={base} />
            </Card>
          ) : null}
          {canManage && !open ? (
            <Card title="Reopen">
              <ActionForm
                action={reopenTicket}
                submitLabel="Reopen"
                variant="secondary"
                fields={[...base, reason("Why it is reopened (5 to 500 characters).")]}
              />
            </Card>
          ) : null}
        </div>
      </div>
    </>
  );
}

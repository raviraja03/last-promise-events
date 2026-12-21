import Link from "next/link";

import {
  AccessDeniedState,
  Alert,
  Badge,
  ButtonLink,
  Card,
  EmptyState,
  ErrorState,
  PageHeader,
} from "@/components/ui";
import { oneOf, paramReader } from "@/lib/api/crm-form";
import { label, options } from "@/lib/api/crm-types";
import { loadPage } from "@/lib/api/staff-admin";
import { formatDateTime, type PageMeta } from "@/lib/api/staff-types";
import {
  CHANNEL_LABELS,
  priorityTone,
  SUPPORT_CATEGORIES,
  SUPPORT_PRIORITIES,
  SUPPORT_STATUSES,
  type SupportSummary,
  type SupportTicket,
  supportStatusTone,
} from "@/lib/api/support-types";
import { hasPermission, requirePermission } from "@/lib/auth/session";

import crm from "@/components/crm/crm.module.css";
import styles from "../content.module.css";

export const metadata = { title: "Support inbox" };

const PATH = "/support";
const VIEWS = ["open", "mine", "unassigned", "escalated", "all"] as const;
const OPEN = "NEW,OPEN,WAITING_ON_CUSTOMER";

export default async function SupportInboxPage({ searchParams }: PageProps<"/support">) {
  const { session, allowed } = await requirePermission("support.tickets.read", PATH);
  if (!allowed) return <AccessDeniedState permission="support.tickets.read" />;

  const text = paramReader(await searchParams);
  const view = oneOf(text("view"), VIEWS) || "open";
  const q = text("q");
  const status = oneOf(text("status"), SUPPORT_STATUSES);
  const priority = oneOf(text("priority"), SUPPORT_PRIORITIES);
  const category = oneOf(text("category"), SUPPORT_CATEGORIES);
  const page = Math.max(1, Number.parseInt(text("page") || "1", 10) || 1);
  const filters: Record<string, string> = {
    view,
    ...(q ? { q } : {}),
    ...(status ? { status } : {}),
    ...(priority ? { priority } : {}),
    ...(category ? { category } : {}),
  };
  const query: Record<string, string> = {
    ...(q ? { q } : {}),
    ...(priority ? { priority } : {}),
    ...(category ? { category } : {}),
    status: status || (view === "all" ? "" : OPEN),
    ...(view === "mine" ? { assignee: "me" } : {}),
    ...(view === "unassigned" ? { assignee: "unassigned" } : {}),
    ...(view === "escalated" ? { escalated: "true" } : {}),
  };
  if (!query.status) delete query.status;

  const [list, summary] = await Promise.all([
    loadPage<SupportTicket[]>(
      `/admin/support/tickets?${new URLSearchParams({ ...query, page: String(page), pageSize: "50" })}`,
      PATH,
    ),
    loadPage<SupportSummary>("/admin/support/summary", PATH),
  ]);
  if (list.kind === "denied") return <AccessDeniedState permission="support.tickets.read" />;
  if (list.kind === "error") return <ErrorState reference={list.failure.requestId} />;
  const meta = list.meta as PageMeta | undefined;
  const counts = summary.kind === "ok" ? summary.data : null;
  const link = (changes: Record<string, string>) =>
    `${PATH}?${new URLSearchParams({ ...filters, ...changes, page: changes.page ?? "1" })}`;

  return (
    <>
      <PageHeader
        eyebrow="Support"
        title="Inbox"
        description="Requests from the contact form, from booking links, and those staff record. Replies are e-mailed to the customer; internal notes are never shown to them."
        actions={
          hasPermission(session, "support.tickets.create") ? (
            <ButtonLink href="/support/new" variant="primary">
              Record a request
            </ButtonLink>
          ) : undefined
        }
      />
      {text("handedOver") ? (
        <Alert tone="info">The ticket was handed over and is no longer in your inbox.</Alert>
      ) : null}
      {counts ? (
        <Card title="Open tickets">
          <dl className={crm.stats}>
            <div>
              <dt>Open</dt>
              <dd>{counts.open}</dd>
            </div>
            <div>
              <dt>Mine</dt>
              <dd>{counts.mine}</dd>
            </div>
            <div>
              <dt>Unassigned</dt>
              <dd>{counts.unassigned}</dd>
            </div>
            <div>
              <dt>Escalated</dt>
              <dd>{counts.escalated}</dd>
            </div>
            <div>
              <dt>Urgent</dt>
              <dd>{counts.urgent}</dd>
            </div>
          </dl>
        </Card>
      ) : null}
      <Card title="Tickets">
        <nav className={styles.actionsRow} aria-label="Views">
          {VIEWS.map((value) =>
            value === view ? (
              <strong key={value}>{label(value)}</strong>
            ) : (
              <Link key={value} href={link({ view: value })}>
                {label(value)}
              </Link>
            ),
          )}
        </nav>
        <form className={styles.filters} method="get">
          <input type="hidden" name="view" value={view} />
          <label>
            Search
            <input
              name="q"
              defaultValue={q}
              placeholder="LPS-…, booking reference, subject, name"
              maxLength={100}
            />
          </label>
          <label>
            Status
            <select name="status" defaultValue={status}>
              {options(SUPPORT_STATUSES, view === "all" ? "Any" : "Any open").map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Priority
            <select name="priority" defaultValue={priority}>
              {options(SUPPORT_PRIORITIES, "Any").map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Category
            <select name="category" defaultValue={category}>
              {options(SUPPORT_CATEGORIES, "Any").map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <button type="submit">Filter</button>
        </form>
        {list.data.length === 0 ? (
          <EmptyState title="No tickets" description="Nothing in this view matches." />
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Ticket</th>
                  <th scope="col">Status</th>
                  <th scope="col">Customer</th>
                  <th scope="col">Assigned to</th>
                  <th scope="col">Updated</th>
                </tr>
              </thead>
              <tbody>
                {list.data.map((ticket) => (
                  <tr key={ticket.id}>
                    <td>
                      <Link href={`/support/${ticket.id}`}>{ticket.subject}</Link>
                      <div className={styles.muted}>
                        <span className={styles.mono}>{ticket.number}</span> · {label(ticket.category)} ·{" "}
                        {CHANNEL_LABELS[ticket.channel] ?? ticket.channel}
                      </div>
                    </td>
                    <td>
                      <div className={styles.badges}>
                        <Badge tone={supportStatusTone(ticket.status)}>{label(ticket.status)}</Badge>
                        <Badge tone={priorityTone(ticket.priority)}>{label(ticket.priority)}</Badge>
                        {ticket.escalation.level > 0 ? (
                          <Badge tone="danger">Escalated {ticket.escalation.level}</Badge>
                        ) : null}
                      </div>
                    </td>
                    <td>
                      {ticket.customer.name}
                      {ticket.orderReference ? (
                        <div className={`${styles.muted} ${styles.mono}`}>{ticket.orderReference}</div>
                      ) : null}
                    </td>
                    <td>{ticket.assignee?.fullName ?? <span className={styles.muted}>Unassigned</span>}</td>
                    <td className={styles.muted}>{formatDateTime(ticket.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {meta && meta.totalPages > 1 ? (
          <nav className={styles.pager} aria-label="Pages">
            {page > 1 ? <Link href={link({ page: String(page - 1) })}>Previous</Link> : null}
            <span>
              Page {meta.page} of {meta.totalPages} ({meta.totalItems} tickets)
            </span>
            {page < meta.totalPages ? <Link href={link({ page: String(page + 1) })}>Next</Link> : null}
          </nav>
        ) : null}
      </Card>
    </>
  );
}

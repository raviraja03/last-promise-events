import Link from "next/link";

import { undoCheckIn } from "@/app/actions/tickets";
import { ActionForm } from "@/components/forms/ActionForm";
import { hidden } from "@/components/forms/fields";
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
import { loadPage } from "@/lib/api/staff-admin";
import { formatDateTime, type PageMeta } from "@/lib/api/staff-types";
import {
  type Attendance,
  CHECK_IN_RESULTS,
  type CheckInLogEntry,
  checkInTone,
  GATE_LABELS,
  ticketTone,
} from "@/lib/api/ticket-types";
import { hasPermission, requirePermission } from "@/lib/auth/session";

import crm from "@/components/crm/crm.module.css";
import styles from "../../../content.module.css";
import tickets from "../../../tickets/tickets.module.css";

export const metadata = { title: "Attendance" };

const percent = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : "—");

/** Attendance dashboard and check-in log for one event (checkin.read, in scope). */
export default async function AttendancePage({
  params,
  searchParams,
}: PageProps<"/check-in/[eventId]/attendance">) {
  const { eventId } = await params;
  const path = `/check-in/${eventId}/attendance`;
  const { session, allowed } = await requirePermission("checkin.read", path);
  if (!allowed) return <AccessDeniedState permission="checkin.read" />;

  const text = paramReader(await searchParams);
  const result = oneOf(text("result"), CHECK_IN_RESULTS);
  const page = Math.max(1, Number.parseInt(text("page") || "1", 10) || 1);
  const filters: Record<string, string> = result ? { result } : {};

  const [report, log] = await Promise.all([
    loadPage<Attendance>(`/admin/check-in/events/${eventId}/attendance`, path),
    loadPage<CheckInLogEntry[]>(
      `/admin/check-in/events/${eventId}/log?${new URLSearchParams({ ...filters, page: String(page), pageSize: "50" })}`,
      path,
    ),
  ]);
  if (report.kind === "denied" || log.kind === "denied")
    return <AccessDeniedState permission="checkin.read" />;
  if (report.kind === "error") return <ErrorState reference={report.failure.requestId} />;
  if (log.kind === "error") return <ErrorState reference={log.failure.requestId} />;
  const { event, totals } = report.data;
  const meta = log.meta as PageMeta | undefined;
  const pageLink = (target: number) => `${path}?${new URLSearchParams({ ...filters, page: String(target) })}`;
  const canUndo = hasPermission(session, "checkin.undo");
  const refusals = CHECK_IN_RESULTS.filter((key) => key !== "ADMITTED");

  return (
    <>
      <PageHeader
        eyebrow="Check-in · Attendance"
        title={event.title}
        description={`${formatDateTime(event.startsAt)} to ${formatDateTime(event.endsAt)}`}
        actions={
          <>
            <Badge tone={ticketTone(event.gate)}>{GATE_LABELS[event.gate]}</Badge>
            {hasPermission(session, "tickets.read") ? (
              <ButtonLink href={`/tickets?eventId=${event.id}`}>Tickets</ButtonLink>
            ) : null}
          </>
        }
      />
      <div className={styles.stack}>
        <Card title="Attendance">
          <dl className={crm.stats}>
            <div>
              <dt>Checked in</dt>
              <dd>{totals.checkedIn}</dd>
            </div>
            <div>
              <dt>Not arrived</dt>
              <dd>{totals.notArrived}</dd>
            </div>
            <div>
              <dt>Tickets issued</dt>
              <dd>{totals.issued}</dd>
            </div>
            <div>
              <dt>Cancelled tickets</dt>
              <dd>{totals.cancelled}</dd>
            </div>
            <div>
              <dt>Attendance</dt>
              <dd>{percent(totals.checkedIn, totals.issued)}</dd>
            </div>
          </dl>
          <progress className={tickets.progress} max={Math.max(totals.issued, 1)} value={totals.checkedIn}>
            {totals.checkedIn} of {totals.issued}
          </progress>
        </Card>

        <div className={styles.columns}>
          <Card title="By ticket type">
            {report.data.byTicketType.length === 0 ? (
              <EmptyState title="No tickets issued" />
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th scope="col">Ticket type</th>
                      <th scope="col">Checked in</th>
                      <th scope="col">Issued</th>
                      <th scope="col">Cancelled</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.data.byTicketType.map((row) => (
                      <tr key={row.ticketTypeName}>
                        <td>{row.ticketTypeName}</td>
                        <td className={crm.number}>{row.checkedIn}</td>
                        <td className={crm.number}>{row.issued}</td>
                        <td className={crm.number}>{row.cancelled}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
          <Card title="Arrivals by hour">
            {report.data.byHour.length === 0 ? (
              <EmptyState title="No arrivals yet" />
            ) : (
              <ul className={crm.list}>
                {report.data.byHour.map((row) => (
                  <li key={row.hour}>
                    {formatDateTime(row.hour)}: <strong>{row.count}</strong>
                    <progress
                      className={tickets.progress}
                      max={Math.max(totals.checkedIn, 1)}
                      value={row.count}
                    />
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className={styles.columns}>
          <Card
            title="Refused scans"
            description="Every refusal is logged. Many invalid scans may mean someone is guessing codes."
          >
            <dl className={crm.stats}>
              {refusals.map((key) => (
                <div key={key}>
                  <dt>{label(key)}</dt>
                  <dd>{report.data.scans[key] ?? 0}</dd>
                </div>
              ))}
            </dl>
          </Card>
          <Card title="Admissions by staff">
            {report.data.byStaff.length === 0 ? (
              <EmptyState title="No admissions yet" />
            ) : (
              <ul className={crm.list}>
                {report.data.byStaff.map((row) => (
                  <li key={row.staffId}>
                    {row.name ?? "Staff"}: <strong>{row.admitted}</strong>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <Card title="Check-in log" description="Every scan at this gate, newest first.">
          <form className={styles.filters} method="get">
            <label>
              Result
              <select name="result" defaultValue={result}>
                {options(CHECK_IN_RESULTS, "Any").map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit">Filter</button>
          </form>
          {log.data.length === 0 ? (
            <EmptyState title="No scans" description={result ? "No scan has this result." : undefined} />
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">Time</th>
                    <th scope="col">Result</th>
                    <th scope="col">Ticket</th>
                    <th scope="col">Staff</th>
                    {canUndo ? <th scope="col">Undo</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {log.data.map((entry) => (
                    <tr key={entry.id}>
                      <td className={styles.muted}>{formatDateTime(entry.createdAt)}</td>
                      <td>
                        <Badge tone={checkInTone(entry.result)}>{label(entry.result)}</Badge>
                        <div className={styles.muted}>
                          {entry.method === "MANUAL" ? "Typed number" : "QR scan"}
                        </div>
                        {entry.undoneAt ? (
                          <div className={styles.muted}>
                            Undone {formatDateTime(entry.undoneAt)}
                            {entry.undoneByName ? ` by ${entry.undoneByName}` : ""}: {entry.undoReason}
                          </div>
                        ) : null}
                      </td>
                      <td>
                        {entry.ticket ? (
                          <>
                            {hasPermission(session, "tickets.read") ? (
                              <Link href={`/tickets/${entry.ticket.id}`} className={styles.mono}>
                                {entry.ticket.number}
                              </Link>
                            ) : (
                              <span className={styles.mono}>{entry.ticket.number}</span>
                            )}
                            <div className={styles.muted}>
                              {entry.ticket.holderName} · {entry.ticket.ticketTypeName}
                            </div>
                          </>
                        ) : (
                          <span className={styles.muted}>—</span>
                        )}
                      </td>
                      <td>{entry.staffName ?? "Staff"}</td>
                      {canUndo ? (
                        <td>
                          {entry.result === "ADMITTED" && !entry.undoneAt ? (
                            <details className={crm.inlineDetails}>
                              <summary>Undo</summary>
                              <ActionForm
                                action={undoCheckIn}
                                submitLabel="Undo admission"
                                variant="danger"
                                confirmMessage="Undo this admission? The ticket can then be scanned again."
                                fields={[
                                  hidden("id", entry.id),
                                  hidden("path", path),
                                  {
                                    name: "reason",
                                    label: "Reason",
                                    type: "textarea",
                                    required: true,
                                    hint: "Recorded in the audit trail (5 to 500 characters).",
                                  },
                                ]}
                              />
                            </details>
                          ) : null}
                        </td>
                      ) : null}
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
                Page {meta.page} of {meta.totalPages} ({meta.totalItems} scans)
              </span>
              {page < meta.totalPages ? <Link href={pageLink(page + 1)}>Next</Link> : null}
            </nav>
          ) : null}
        </Card>
      </div>
    </>
  );
}

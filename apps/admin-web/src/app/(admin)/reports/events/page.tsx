import Link from "next/link";

import { Kpi, KpiGrid } from "@/components/reports/Charts";
import { ExportLinks, ReportFilters, ReportProblem } from "@/components/reports/ReportFilters";
import { AccessDeniedState, Card, EmptyState, PageHeader } from "@/components/ui";
import { paramReader } from "@/lib/api/crm-form";
import { label } from "@/lib/api/crm-types";
import {
  type EventsReport,
  formatCount,
  formatRate,
  formatRupees,
  rangeParams,
  type ReportAccessInfo,
} from "@/lib/api/report-types";
import { loadPage } from "@/lib/api/staff-admin";
import { formatDateTime, type PageMeta } from "@/lib/api/staff-types";
import { requirePermission } from "@/lib/auth/session";

import report from "@/components/reports/reports.module.css";
import styles from "../../content.module.css";

export const metadata = { title: "Event performance" };

const PATH = "/reports/events";

export default async function EventReportPage({ searchParams }: PageProps<"/reports/events">) {
  const { allowed } = await requirePermission("reports.read", PATH);
  if (!allowed) return <AccessDeniedState permission="reports.read" />;
  const text = paramReader(await searchParams);
  const query = rangeParams(text);
  const page = Math.max(1, Number.parseInt(text("page") || "1", 10) || 1);
  const [result, info] = await Promise.all([
    loadPage<EventsReport>(
      `/admin/reports/events?${new URLSearchParams({ ...query, page: String(page), pageSize: "50" })}`,
      PATH,
    ),
    loadPage<ReportAccessInfo>("/admin/reports/access", PATH),
  ]);
  if (result.kind === "denied") return <AccessDeniedState permission="reports.read" />;
  const header = (
    <PageHeader
      eyebrow="Reports"
      title="Event performance"
      description="Events starting in the chosen days: capacity, tickets sold and held, bookings, cancellations and attendance over each event's whole sales period."
    />
  );
  if (result.kind === "error") {
    return (
      <>
        {header}
        <ReportProblem failure={result.failure} path={PATH} />
      </>
    );
  }
  const data = result.data;
  const meta = result.meta as PageMeta | undefined;
  const access = info.kind === "ok" ? info.data : null;
  const link = (target: number) => `${PATH}?${new URLSearchParams({ ...query, page: String(target) })}`;

  return (
    <>
      {header}
      <ReportFilters path={PATH} range={data.range} events={access?.events ?? []} eventId={query.eventId} />
      <ExportLinks
        keys={["events", "tickets"]}
        available={access?.exports ?? []}
        query={{ ...query, from: data.range.from, to: data.range.to }}
      />
      <KpiGrid label="Totals">
        <Kpi label="Events" value={formatCount(data.totals.events)} />
        <Kpi
          label="Sell-through"
          value={formatRate(data.totals.sellThrough)}
          note={`${formatCount(data.totals.sold)} of ${formatCount(data.totals.capacity)} sold`}
        />
        <Kpi label="Held now" value={formatCount(data.totals.held)} note="In unpaid bookings" />
        <Kpi
          label="Attendance"
          value={formatRate(data.totals.attendanceRate)}
          note={`${formatCount(data.totals.ticketsCheckedIn)} checked in of ${formatCount(data.totals.ticketsIssued - data.totals.ticketsCancelled)} valid tickets`}
        />
      </KpiGrid>
      <Card title="Events">
        {data.items.length === 0 ? (
          <EmptyState
            title="No events start in this range"
            description="Choose other days, or another event."
          />
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Event</th>
                  <th scope="col">Starts</th>
                  <th scope="col" className={report.numeric}>
                    Capacity
                  </th>
                  <th scope="col" className={report.numeric}>
                    Sold
                  </th>
                  <th scope="col" className={report.numeric}>
                    Held
                  </th>
                  <th scope="col" className={report.numeric}>
                    Sell-through
                  </th>
                  <th scope="col" className={report.numeric}>
                    Confirmed bookings
                  </th>
                  <th scope="col" className={report.numeric}>
                    Cancelled
                  </th>
                  <th scope="col" className={report.numeric}>
                    Checked in
                  </th>
                  <th scope="col" className={report.numeric}>
                    Attendance
                  </th>
                  {data.financeVisible ? (
                    <th scope="col" className={report.numeric}>
                      Gross captured
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {data.items.map((row) => (
                  <tr key={row.eventId}>
                    <td>
                      <Link
                        href={`/reports/bookings?${new URLSearchParams({ from: data.range.from, to: data.range.to, eventId: row.eventId })}`}
                      >
                        {row.title}
                      </Link>
                      <div className={styles.muted}>
                        {row.cityName} · {label(row.status)}
                      </div>
                    </td>
                    <td>{formatDateTime(row.startsAt)}</td>
                    <td className={report.numeric}>{formatCount(row.capacity)}</td>
                    <td className={report.numeric}>{formatCount(row.sold)}</td>
                    <td className={report.numeric}>{formatCount(row.held)}</td>
                    <td className={report.numeric}>{formatRate(row.sellThrough)}</td>
                    <td className={report.numeric}>{formatCount(row.ordersConfirmed)}</td>
                    <td className={report.numeric}>
                      {formatCount(row.ordersCancelled)}
                      {row.ordersCancelledAfterConfirmation ? (
                        <div className={styles.muted}>
                          {row.ordersCancelledAfterConfirmation} after confirmation
                        </div>
                      ) : null}
                    </td>
                    <td className={report.numeric}>
                      {formatCount(row.ticketsCheckedIn)} /{" "}
                      {formatCount(row.ticketsIssued - row.ticketsCancelled)}
                    </td>
                    <td className={report.numeric}>{formatRate(row.attendanceRate)}</td>
                    {data.financeVisible ? (
                      <td className={report.numeric}>{formatRupees(row.grossCapturedMinor ?? 0)}</td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {meta && meta.totalPages > 1 ? (
          <nav className={styles.pager} aria-label="Pages">
            {page > 1 ? <Link href={link(page - 1)}>Previous</Link> : null}
            <span>
              Page {meta.page} of {meta.totalPages}
            </span>
            {page < meta.totalPages ? <Link href={link(page + 1)}>Next</Link> : null}
          </nav>
        ) : null}
      </Card>
    </>
  );
}

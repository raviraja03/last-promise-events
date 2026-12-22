import { BarChart, Kpi, KpiGrid } from "@/components/reports/Charts";
import { ExportLinks, ReportFilters, ReportProblem } from "@/components/reports/ReportFilters";
import { AccessDeniedState, Card, PageHeader } from "@/components/ui";
import { paramReader } from "@/lib/api/crm-form";
import { label } from "@/lib/api/crm-types";
import {
  type BookingsReport,
  formatCount,
  formatDay,
  formatRate,
  rangeParams,
  type ReportAccessInfo,
} from "@/lib/api/report-types";
import { loadPage } from "@/lib/api/staff-admin";
import { requirePermission } from "@/lib/auth/session";

import report from "@/components/reports/reports.module.css";
import styles from "../../content.module.css";

export const metadata = { title: "Booking report" };

const PATH = "/reports/bookings";

export default async function BookingReportPage({ searchParams }: PageProps<"/reports/bookings">) {
  const { allowed } = await requirePermission("reports.read", PATH);
  if (!allowed) return <AccessDeniedState permission="reports.read" />;
  const query = rangeParams(paramReader(await searchParams));
  const [result, info] = await Promise.all([
    loadPage<BookingsReport>(`/admin/reports/bookings?${new URLSearchParams(query)}`, PATH),
    loadPage<ReportAccessInfo>("/admin/reports/access", PATH),
  ]);
  if (result.kind === "denied") return <AccessDeniedState permission="reports.read" />;
  const header = (
    <PageHeader
      eyebrow="Reports"
      title="Bookings"
      description="Ticket bookings for events in your access: how many were started, how many were confirmed, by channel, and what was cancelled. Amounts are in the finance report."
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
  const access = info.kind === "ok" ? info.data : null;
  const series = (key: "created" | "confirmed" | "cancelled") =>
    data.trend.map((row) => ({ label: formatDay(row.day), value: row[key] }));

  return (
    <>
      {header}
      <ReportFilters path={PATH} range={data.range} events={access?.events ?? []} eventId={query.eventId} />
      <ExportLinks
        keys={["bookings", "tickets"]}
        available={access?.exports ?? []}
        query={{ ...query, from: data.range.from, to: data.range.to }}
      />
      <KpiGrid label="Bookings">
        <Kpi
          label="Created"
          value={formatCount(data.created.orders)}
          note={`${formatCount(data.created.tickets)} tickets requested`}
        />
        <Kpi
          label="Conversion"
          value={formatRate(data.conversion.rate)}
          note={`${formatCount(data.conversion.reachedConfirmation)} of those were confirmed`}
        />
        <Kpi
          label="Confirmed in range"
          value={formatCount(data.confirmed.orders)}
          note={`${formatCount(data.confirmed.tickets)} tickets · ${formatCount(data.confirmed.cancelledSince)} cancelled since`}
        />
        <Kpi
          label="Cancelled in range"
          value={formatCount(data.cancellations.orders)}
          note={`${formatCount(data.cancellations.afterConfirmation)} after confirmation · ${formatCount(data.cancellations.tickets)} tickets`}
        />
      </KpiGrid>
      <div className={report.grid2}>
        <Card title="Bookings created per day">
          <BarChart
            title="Bookings created per day"
            valueLabel="Bookings created"
            points={series("created")}
            format={formatCount}
          />
        </Card>
        <Card title="Bookings confirmed per day">
          <BarChart
            title="Bookings confirmed per day"
            valueLabel="Bookings confirmed"
            points={series("confirmed")}
            format={formatCount}
          />
        </Card>
      </div>
      <div className={report.grid2}>
        <Card title="By status" description="Bookings created in the range, by their status now.">
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Status</th>
                <th scope="col" className={report.numeric}>
                  Bookings
                </th>
                <th scope="col" className={report.numeric}>
                  Tickets
                </th>
              </tr>
            </thead>
            <tbody>
              {data.byStatus.map((row) => (
                <tr key={row.status}>
                  <td>{label(row.status)}</td>
                  <td className={report.numeric}>{formatCount(row.orders)}</td>
                  <td className={report.numeric}>{formatCount(row.tickets)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <Card title="By channel" description="Website bookings and bookings staff made for a buyer.">
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Channel</th>
                <th scope="col" className={report.numeric}>
                  Created
                </th>
                <th scope="col" className={report.numeric}>
                  Confirmed
                </th>
                <th scope="col" className={report.numeric}>
                  Conversion
                </th>
              </tr>
            </thead>
            <tbody>
              {data.byChannel.map((row) => (
                <tr key={row.channel}>
                  <td>{row.channel === "WEB" ? "Website" : "Staff"}</td>
                  <td className={report.numeric}>{formatCount(row.orders)}</td>
                  <td className={report.numeric}>{formatCount(row.reachedConfirmation)}</td>
                  <td className={report.numeric}>{formatRate(row.conversionRate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>
    </>
  );
}

import { Fragment } from "react";

import { Kpi, KpiGrid, LineChart } from "@/components/reports/Charts";
import { ExportLinks, NotRecorded, ReportFilters, ReportProblem } from "@/components/reports/ReportFilters";
import { AccessDeniedState, Alert, Card, PageHeader } from "@/components/ui";
import { paramReader } from "@/lib/api/crm-form";
import { label } from "@/lib/api/crm-types";
import {
  type FinanceReport,
  formatCount,
  formatDay,
  formatRate,
  formatRupees,
  rangeParams,
  type ReportAccessInfo,
} from "@/lib/api/report-types";
import { loadPage } from "@/lib/api/staff-admin";
import { hasPermission, requirePermission } from "@/lib/auth/session";

import report from "@/components/reports/reports.module.css";
import styles from "../../content.module.css";

export const metadata = { title: "Finance report" };

const PATH = "/reports/finance";

/**
 * Finance (D28.2): recorded facts only. No net figure, refunds, gateway fees or settlements are shown
 * as numbers until the accounting rules (D6, D11) are approved; they are named as not recorded.
 */
export default async function FinanceReportPage({ searchParams }: PageProps<"/reports/finance">) {
  const { session, allowed } = await requirePermission("reports.read", PATH);
  if (!allowed) return <AccessDeniedState permission="reports.read" />;
  if (!hasPermission(session, "payments.read")) return <AccessDeniedState permission="payments.read" />;
  const query = rangeParams(paramReader(await searchParams));
  const [result, info] = await Promise.all([
    loadPage<FinanceReport>(`/admin/reports/finance?${new URLSearchParams(query)}`, PATH),
    loadPage<ReportAccessInfo>("/admin/reports/access", PATH),
  ]);
  if (result.kind === "denied") return <AccessDeniedState permission="payments.read" />;
  const header = (
    <PageHeader
      eyebrow="Reports"
      title="Finance"
      description="Recorded facts only: what the payment gateway captured, how many payments were completed, and the amounts recorded on bookings. Net revenue is not calculated."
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
  const amounts = data.bookingAmounts;

  return (
    <>
      {header}
      <Alert tone="warning" title="Test-mode payments">
        Payments come from the fake gateway until a real one is chosen (D6). Prices are provisional and GST is
        recorded as zero until fees, GST and refunds are decided with the CA (D11).
      </Alert>
      <ReportFilters path={PATH} range={data.range} events={access?.events ?? []} eventId={query.eventId} />
      <ExportLinks
        keys={["payments", "bookings"]}
        available={access?.exports ?? []}
        query={{ ...query, from: data.range.from, to: data.range.to }}
      />
      <KpiGrid label="Finance">
        <Kpi
          label="Gross captured"
          value={formatRupees(data.gross.capturedMinor)}
          note={`${formatCount(data.gross.capturedPayments)} payments captured in the range`}
        />
        <Kpi
          label="Collection"
          value={formatRate(data.collection.rate)}
          note={`${formatCount(data.collection.paymentsCaptured)} of ${formatCount(data.collection.paymentsStarted)} payments started were captured`}
        />
        <Kpi
          label="Recorded on bookings"
          value={formatRupees(amounts.totalMinor)}
          note={`${formatCount(amounts.ordersConfirmed)} confirmed bookings`}
        />
        <Kpi
          label="GST recorded"
          value={formatRupees(amounts.taxMinor)}
          note={`${formatCount(amounts.provisionalOrders)} bookings with provisional pricing`}
        />
      </KpiGrid>
      <Card
        title="Captured per day"
        description="By the day the gateway captured the payment (India Standard Time)."
      >
        <LineChart
          title="Captured per day"
          valueLabel="Captured (INR)"
          points={data.trend.map((row) => ({ label: formatDay(row.day), value: row.capturedMinor }))}
          format={formatRupees}
        />
      </Card>
      <div className={report.grid2}>
        <Card
          title="Amounts recorded on bookings"
          description="Bookings first confirmed in the range, including any cancelled since (there are no refunds)."
        >
          <dl className={styles.definition}>
            <dt>Ticket subtotal</dt>
            <dd>{formatRupees(amounts.subtotalMinor)}</dd>
            <dt>Booking fee charged to buyers</dt>
            <dd>{formatRupees(amounts.bookingFeeMinor)}</dd>
            <dt>GST</dt>
            <dd>{formatRupees(amounts.taxMinor)}</dd>
            <dt>Total</dt>
            <dd>{formatRupees(amounts.totalMinor)}</dd>
            <dt>Free bookings</dt>
            <dd>{formatCount(amounts.freeOrders)}</dd>
            <dt>Cancelled since</dt>
            <dd>{formatCount(amounts.cancelledSince)}</dd>
          </dl>
          <p className={styles.muted}>{amounts.taxNote}</p>
        </Card>
        <Card title="Settlement check" description="Captured payments by what happened to their booking.">
          <dl className={styles.definition}>
            <dt>On confirmed bookings</dt>
            <dd>
              {formatRupees(data.settlementCheck.capturedOnConfirmedOrdersMinor)} (
              {formatCount(data.settlementCheck.capturedOnConfirmedOrders)})
            </dd>
            {data.settlementCheck.capturedOnOtherOrders.map((row) => (
              <Fragment key={row.orderStatus}>
                <dt>On {label(row.orderStatus).toLowerCase()} bookings</dt>
                <dd>
                  {formatRupees(row.capturedMinor)} ({formatCount(row.payments)})
                </dd>
              </Fragment>
            ))}
          </dl>
          <dl>
            <NotRecorded label="Provider settlements" note={data.settlementCheck.settlements} />
          </dl>
        </Card>
      </div>
      <div className={report.grid2}>
        <Card title="Not recorded yet">
          <dl>
            <NotRecorded label="Refunds" note={data.notRecorded.refunds} />
            <NotRecorded label="Gateway fees" note={data.notRecorded.gatewayFees} />
            <NotRecorded label="Net revenue" note={data.notRecorded.netRevenue} />
          </dl>
        </Card>
        <Card title="Reconciliation issues" description="Opened and resolved in the range, and open now.">
          {data.reconciliation ? (
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Kind</th>
                  <th scope="col" className={report.numeric}>
                    Opened
                  </th>
                  <th scope="col" className={report.numeric}>
                    Resolved
                  </th>
                  <th scope="col" className={report.numeric}>
                    Open now
                  </th>
                  <th scope="col" className={report.numeric}>
                    Open amount
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.reconciliation.map((row) => (
                  <tr key={row.kind}>
                    <td>{label(row.kind)}</td>
                    <td className={report.numeric}>{formatCount(row.opened)}</td>
                    <td className={report.numeric}>{formatCount(row.resolved)}</td>
                    <td className={report.numeric}>{formatCount(row.openNow)}</td>
                    <td className={report.numeric}>{formatRupees(row.openAmountMinor)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className={styles.muted}>
              Not every issue belongs to an event, so issues show only for all events with access to all of
              them.
            </p>
          )}
        </Card>
      </div>
    </>
  );
}

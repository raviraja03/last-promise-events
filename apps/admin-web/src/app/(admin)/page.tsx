import Link from "next/link";

import { BarChart, CategoryBars, Kpi, KpiGrid, LineChart } from "@/components/reports/Charts";
import { ReportFilters, ReportProblem } from "@/components/reports/ReportFilters";
import { Card, PageHeader } from "@/components/ui";
import { filterNavigation, navigation } from "@/config/navigation";
import { paramReader } from "@/lib/api/crm-form";
import { label } from "@/lib/api/crm-types";
import {
  type Dashboard,
  formatCount,
  formatDay,
  formatRate,
  formatRupees,
  rangeParams,
  type ReportAccessInfo,
} from "@/lib/api/report-types";
import { loadPage } from "@/lib/api/staff-admin";
import { hasPermission, requireSession } from "@/lib/auth/session";

import styles from "./dashboard.module.css";

export const metadata = { title: "Dashboard" };

/**
 * The admin dashboard (Phase 10, D28): KPI cards and charts for the sections the signed-in staff member
 * may see (bookings within their event scope; revenue with payments.read; CRM and operations at GLOBAL
 * scope). Staff without reports.read see the list of their sections only. Every figure comes from
 * apps/api's reports routes; nothing here is simulated or cached.
 */
export default async function DashboardPage({ searchParams }: PageProps<"/">) {
  const session = await requireSession();
  const sections = filterNavigation(navigation, session.permissions, { all: session.isSuperAdmin }).filter(
    (group) => group.id !== "dashboard",
  );
  const sectionsCard = (
    <Card title="Your sections" description="The parts of the admin panel your access covers.">
      <ul className={styles.sectionList}>
        {sections.map((group) => (
          <li key={group.id}>
            <Link href={group.items[0]!.href}>{group.label}</Link>
            <span className={styles.metricSource}>{group.items.length} pages</span>
          </li>
        ))}
      </ul>
    </Card>
  );

  if (!hasPermission(session, "reports.read")) {
    return (
      <>
        <PageHeader eyebrow="Overview" title={`Welcome, ${session.user.name}`} />
        {sectionsCard}
      </>
    );
  }

  const query = rangeParams(paramReader(await searchParams));
  const [dashboard, info] = await Promise.all([
    loadPage<Dashboard>(`/admin/reports/dashboard?${new URLSearchParams(query)}`, "/"),
    loadPage<ReportAccessInfo>("/admin/reports/access", "/"),
  ]);
  if (dashboard.kind === "error") {
    return (
      <>
        <PageHeader eyebrow="Overview" title={`Welcome, ${session.user.name}`} />
        <ReportProblem failure={dashboard.failure} path="/" />
      </>
    );
  }
  if (dashboard.kind === "denied") {
    return (
      <>
        <PageHeader eyebrow="Overview" title={`Welcome, ${session.user.name}`} />
        {sectionsCard}
      </>
    );
  }
  const data = dashboard.data;
  const events = info.kind === "ok" ? info.data.events : [];
  const days = (rows: { day: string }[]) => rows.map((row) => formatDay(row.day));

  return (
    <>
      <PageHeader
        eyebrow="Overview"
        title={`Welcome, ${session.user.name}`}
        description="Live figures from bookings, payments, CRM and operations for the chosen days (India Standard Time). Sections appear only where your access allows."
      />
      <ReportFilters path="/" range={data.range} events={events} eventId={data.eventId ?? undefined} />

      <KpiGrid label="Bookings">
        <Kpi
          label="Bookings created"
          value={formatCount(data.bookings.ordersCreated)}
          note="Orders started in the range"
        />
        <Kpi
          label="Bookings confirmed"
          value={formatCount(data.bookings.ordersConfirmed)}
          note={`${formatCount(data.bookings.ticketsBooked)} tickets`}
        />
        <Kpi
          label="Conversion"
          value={formatRate(data.bookings.conversionRate)}
          note="Created orders that were confirmed"
        />
        <Kpi
          label="Cancellations"
          value={formatCount(data.bookings.cancellations)}
          note="Orders cancelled in the range"
        />
        {data.finance ? (
          <Kpi
            label="Gross captured"
            value={formatRupees(data.finance.capturedMinor)}
            note={`${formatCount(data.finance.capturedPayments)} payments · before refunds and fees (not recorded yet)`}
          />
        ) : null}
      </KpiGrid>

      <div className={styles.columns}>
        <Card title="Bookings confirmed per day">
          <BarChart
            title="Bookings confirmed per day"
            valueLabel="Bookings confirmed"
            points={data.bookings.trend.map((row, index) => ({
              label: days(data.bookings.trend)[index]!,
              value: row.confirmed,
            }))}
            format={formatCount}
          />
          <p className={styles.metricSource}>
            <Link href={`/reports/bookings?${new URLSearchParams(query)}`}>Booking report</Link>
          </p>
        </Card>
        {data.finance ? (
          <Card
            title="Captured payments per day"
            description="Gross: what the gateway captured, by capture day."
          >
            <LineChart
              title="Captured payments per day"
              valueLabel="Captured (INR)"
              points={data.finance.trend.map((row) => ({
                label: formatDay(row.day),
                value: row.capturedMinor,
              }))}
              format={formatRupees}
            />
            <p className={styles.metricSource}>
              <Link href={`/reports/finance?${new URLSearchParams(query)}`}>Finance report</Link>
              {data.finance.openReconciliationIssues
                ? ` · ${data.finance.openReconciliationIssues} open reconciliation issues`
                : null}
            </p>
          </Card>
        ) : null}
      </div>

      {data.crm || data.operations ? (
        <div className={styles.columns}>
          {data.crm ? (
            <Card
              title="Sales pipeline today"
              description={`${formatCount(data.crm.newLeads)} new leads and ${formatCount(data.crm.enquiries)} enquiries in the range · win rate ${formatRate(data.crm.winRate)} · ${formatCount(data.crm.overdueFollowUps)} follow-ups overdue. Not filtered by event.`}
            >
              <CategoryBars
                title="Open leads by stage"
                rows={data.crm.pipeline.map((stage) => ({
                  label: label(stage.stage),
                  value: stage.leads,
                  note: stage.estimatedBudgetMinor
                    ? `${formatRupees(stage.estimatedBudgetMinor)} estimated`
                    : undefined,
                }))}
                format={formatCount}
              />
              <p className={styles.metricSource}>
                <Link
                  href={`/reports/crm?${new URLSearchParams({ from: data.range.from, to: data.range.to })}`}
                >
                  CRM report
                </Link>
              </p>
            </Card>
          ) : null}
          {data.operations ? (
            <Card
              title="Operations"
              description="Tasks due and incidents in the range. Not filtered by event."
            >
              <dl className={styles.opsList}>
                <div>
                  <dt>Tasks due</dt>
                  <dd>{formatCount(data.operations.tasksDue)}</dd>
                </div>
                <div>
                  <dt>Overdue</dt>
                  <dd>{formatCount(data.operations.tasksOverdue)}</dd>
                </div>
                <div>
                  <dt>Completion</dt>
                  <dd>{formatRate(data.operations.completionRate)}</dd>
                </div>
                <div>
                  <dt>Incidents</dt>
                  <dd>{formatCount(data.operations.incidents)}</dd>
                </div>
                <div>
                  <dt>Open incidents now</dt>
                  <dd>{formatCount(data.operations.openIncidents)}</dd>
                </div>
                <div>
                  <dt>Budget / recorded expenses</dt>
                  <dd>
                    {formatRupees(data.operations.budgetMinor)} /{" "}
                    {formatRupees(data.operations.expensesMinor)}
                  </dd>
                </div>
              </dl>
              <p className={styles.metricSource}>
                <Link
                  href={`/reports/operations?${new URLSearchParams({ from: data.range.from, to: data.range.to })}`}
                >
                  Operations report
                </Link>
              </p>
            </Card>
          ) : null}
        </div>
      ) : null}

      {sectionsCard}
    </>
  );
}

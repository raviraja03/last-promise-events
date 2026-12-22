import { Kpi, KpiGrid } from "@/components/reports/Charts";
import { ExportLinks, ReportFilters, ReportProblem } from "@/components/reports/ReportFilters";
import { AccessDeniedState, Card, EmptyState, PageHeader } from "@/components/ui";
import { paramReader } from "@/lib/api/crm-form";
import { label } from "@/lib/api/crm-types";
import {
  formatCount,
  formatRate,
  formatRupees,
  type OperationsReport,
  rangeParams,
  type ReportAccessInfo,
} from "@/lib/api/report-types";
import { loadPage } from "@/lib/api/staff-admin";
import { formatDateTime } from "@/lib/api/staff-types";
import { requirePermission } from "@/lib/auth/session";

import report from "@/components/reports/reports.module.css";
import styles from "../../content.module.css";

export const metadata = { title: "Operations report" };

const PATH = "/reports/operations";

export default async function OperationsReportPage({ searchParams }: PageProps<"/reports/operations">) {
  const { allowed } = await requirePermission("reports.read", PATH);
  if (!allowed) return <AccessDeniedState permission="reports.read" />;
  const { from, to } = rangeParams(paramReader(await searchParams));
  const query = { ...(from ? { from } : {}), ...(to ? { to } : {}) };
  const [result, info] = await Promise.all([
    loadPage<OperationsReport>(`/admin/reports/operations?${new URLSearchParams(query)}`, PATH),
    loadPage<ReportAccessInfo>("/admin/reports/access", PATH),
  ]);
  if (result.kind === "denied") return <AccessDeniedState permission="reports.read" />;
  const header = (
    <PageHeader
      eyebrow="Reports"
      title="Operations"
      description="Event project tasks, budgets and recorded expenses, incidents and staff activity. Needs report access to all records (GLOBAL scope)."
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

  return (
    <>
      {header}
      <ReportFilters path={PATH} range={data.range} events={[]} showEvent={false} />
      <ExportLinks
        keys={["tasks", "expenses", "incidents", "staff-activity"]}
        available={access?.exports ?? []}
        query={{ from: data.range.from, to: data.range.to }}
      />
      <KpiGrid label="Operations">
        <Kpi
          label="Tasks due"
          value={formatCount(data.tasks.due)}
          note={`${formatRate(data.tasks.completionRate)} completed`}
        />
        <Kpi
          label="Overdue tasks"
          value={formatCount(data.tasks.overdue)}
          note={`${formatCount(data.tasks.blocked)} blocked`}
        />
        <Kpi
          label="Budget used"
          value={formatRate(data.budgets.usedShare)}
          note={`${formatCount(data.budgets.overBudget)} projects over budget`}
        />
        <Kpi label="Incidents" value={formatCount(data.incidents.total)} note="Occurred in the range" />
      </KpiGrid>
      <div className={report.grid2}>
        <Card title="Task completion" description={data.tasks.note}>
          <dl className={styles.definition}>
            <dt>Done on time</dt>
            <dd>{formatCount(data.tasks.doneOnTime)}</dd>
            <dt>Done late</dt>
            <dd>{formatCount(data.tasks.doneLate)}</dd>
            <dt>Overdue</dt>
            <dd>{formatCount(data.tasks.overdue)}</dd>
            <dt>Not yet due</dt>
            <dd>{formatCount(data.tasks.upcoming)}</dd>
            <dt>Cancelled</dt>
            <dd>{formatCount(data.tasks.cancelled)}</dd>
            <dt>On-time rate</dt>
            <dd>{formatRate(data.tasks.onTimeRate)}</dd>
          </dl>
        </Card>
        <Card title="Expenses by category" description={data.expenses.note}>
          {data.expenses.byCategory.length === 0 ? (
            <EmptyState title="No expenses in this range" />
          ) : (
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Category</th>
                  <th scope="col" className={report.numeric}>
                    Expenses
                  </th>
                  <th scope="col" className={report.numeric}>
                    Amount
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.expenses.byCategory.map((row) => (
                  <tr key={row.category}>
                    <td>{label(row.category)}</td>
                    <td className={report.numeric}>{formatCount(row.expenses)}</td>
                    <td className={report.numeric}>{formatRupees(row.amountMinor)}</td>
                  </tr>
                ))}
                <tr>
                  <th scope="row">Total</th>
                  <td className={report.numeric}>{formatCount(data.expenses.count)}</td>
                  <td className={report.numeric}>{formatRupees(data.expenses.totalMinor)}</td>
                </tr>
              </tbody>
            </table>
          )}
        </Card>
      </div>
      <Card
        title="Event budgets"
        description={`Projects starting in the range (or created in it, without a start date). ${data.budgets.note}`}
      >
        {data.budgets.items.length === 0 ? (
          <EmptyState title="No projects in this range" />
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Project</th>
                  <th scope="col">Starts</th>
                  <th scope="col" className={report.numeric}>
                    Budget
                  </th>
                  <th scope="col" className={report.numeric}>
                    Recorded expenses
                  </th>
                  <th scope="col" className={report.numeric}>
                    Used
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.budgets.items.map((row) => (
                  <tr key={row.projectId}>
                    <td>
                      {row.name}
                      <div className={styles.muted}>{label(row.status)}</div>
                    </td>
                    <td>{formatDateTime(row.startsAt)}</td>
                    <td className={report.numeric}>{formatRupees(row.budgetMinor)}</td>
                    <td className={report.numeric}>
                      {formatRupees(row.expensesMinor)}
                      <div className={styles.muted}>{formatCount(row.expenseCount)} expenses</div>
                    </td>
                    <td className={report.numeric}>{formatRate(row.usedShare)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data.budgets.truncated ? (
          <p className={styles.muted}>
            The first 100 projects are listed; the totals above cover all {data.budgets.projects}.
          </p>
        ) : null}
      </Card>
      <Card
        title="Incidents"
        description="Incidents that occurred in the range, by severity; open now counts every unresolved incident."
      >
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Severity</th>
              <th scope="col" className={report.numeric}>
                Incidents
              </th>
              <th scope="col" className={report.numeric}>
                Open
              </th>
              <th scope="col" className={report.numeric}>
                Investigating
              </th>
              <th scope="col" className={report.numeric}>
                Resolved or closed
              </th>
              <th scope="col" className={report.numeric}>
                Mean hours to resolve
              </th>
              <th scope="col" className={report.numeric}>
                Open now
              </th>
            </tr>
          </thead>
          <tbody>
            {data.incidents.bySeverity.map((row) => {
              const count = (status: string) =>
                row.byStatus.find((item) => item.status === status)?.incidents ?? 0;
              return (
                <tr key={row.severity}>
                  <td>{label(row.severity)}</td>
                  <td className={report.numeric}>{formatCount(row.incidents)}</td>
                  <td className={report.numeric}>{formatCount(count("OPEN"))}</td>
                  <td className={report.numeric}>{formatCount(count("INVESTIGATING"))}</td>
                  <td className={report.numeric}>{formatCount(count("RESOLVED") + count("CLOSED"))}</td>
                  <td className={report.numeric}>{row.meanHoursToResolve ?? "n/a"}</td>
                  <td className={report.numeric}>{formatCount(row.openNow)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
      {data.staffActivity ? (
        <div className={report.grid2}>
          <Card
            title="Staff activity"
            description="Recorded admin actions per staff member in the range (from the audit log)."
          >
            {data.staffActivity.staff.length === 0 ? (
              <EmptyState title="No staff actions in this range" />
            ) : (
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">Staff member</th>
                    <th scope="col" className={report.numeric}>
                      Actions
                    </th>
                    <th scope="col">Last action</th>
                  </tr>
                </thead>
                <tbody>
                  {data.staffActivity.staff.map((row) => (
                    <tr key={row.staffId}>
                      <td>{row.name}</td>
                      <td className={report.numeric}>{formatCount(row.actions)}</td>
                      <td>{formatDateTime(row.lastAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
          <Card title="Most frequent actions">
            <table className={styles.table}>
              <tbody>
                {data.staffActivity.topActions.map((row) => (
                  <tr key={row.action}>
                    <td className={styles.mono}>{row.action}</td>
                    <td className={report.numeric}>{formatCount(row.count)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>
      ) : (
        <p className={styles.muted}>Staff activity needs audit log access (audit.read).</p>
      )}
    </>
  );
}

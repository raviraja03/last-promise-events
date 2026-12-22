import { CategoryBars, Kpi, KpiGrid } from "@/components/reports/Charts";
import { ExportLinks, ReportFilters, ReportProblem } from "@/components/reports/ReportFilters";
import { AccessDeniedState, Card, EmptyState, PageHeader } from "@/components/ui";
import { paramReader } from "@/lib/api/crm-form";
import { label } from "@/lib/api/crm-types";
import {
  type CrmReport,
  formatCount,
  formatRate,
  formatRupees,
  rangeParams,
  type ReportAccessInfo,
} from "@/lib/api/report-types";
import { loadPage } from "@/lib/api/staff-admin";
import { requirePermission } from "@/lib/auth/session";

import report from "@/components/reports/reports.module.css";
import styles from "../../content.module.css";

export const metadata = { title: "CRM report" };

const PATH = "/reports/crm";

export default async function CrmReportPage({ searchParams }: PageProps<"/reports/crm">) {
  const { allowed } = await requirePermission("reports.read", PATH);
  if (!allowed) return <AccessDeniedState permission="reports.read" />;
  const { from, to } = rangeParams(paramReader(await searchParams));
  const query = { ...(from ? { from } : {}), ...(to ? { to } : {}) };
  const [result, info] = await Promise.all([
    loadPage<CrmReport>(`/admin/reports/crm?${new URLSearchParams(query)}`, PATH),
    loadPage<ReportAccessInfo>("/admin/reports/access", PATH),
  ]);
  if (result.kind === "denied") {
    return <AccessDeniedState permission="reports.read" />;
  }
  const header = (
    <PageHeader
      eyebrow="Reports"
      title="CRM"
      description="Enquiries and leads created in the chosen days, follow-ups due in them, and the open pipeline today. Needs report access to all records (GLOBAL scope)."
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
        keys={["leads", "follow-ups"]}
        available={access?.exports ?? []}
        query={{ from: data.range.from, to: data.range.to }}
      />
      <KpiGrid label="CRM">
        <Kpi
          label="Enquiries"
          value={formatCount(data.enquiries.total)}
          note={`${formatRate(data.enquiries.conversionRate)} became leads`}
        />
        <Kpi
          label="New leads"
          value={formatCount(data.leads.total)}
          note={`${formatCount(data.leads.unassigned)} not assigned`}
        />
        <Kpi
          label="Win rate"
          value={formatRate(data.leads.winRate)}
          note={`${formatCount(data.leads.won)} won · ${formatCount(data.leads.lost)} lost of these leads`}
        />
        <Kpi
          label="Follow-ups on time"
          value={formatRate(data.followUps.onTimeRate)}
          note={`${formatCount(data.followUps.overdue)} overdue now`}
        />
      </KpiGrid>
      <div className={report.grid2}>
        <Card title="Open pipeline today" description={data.pipeline.note}>
          <CategoryBars
            title="Open leads by stage"
            rows={data.pipeline.stages.map((stage) => ({
              label: label(stage.stage),
              value: stage.leads,
              note: stage.leadsWithBudget
                ? `${formatRupees(stage.estimatedBudgetMinor)} estimated (${stage.leadsWithBudget})`
                : undefined,
            }))}
            format={formatCount}
          />
        </Card>
        <Card title="Leads by source" description="Leads created in the range.">
          {data.leads.bySource.length === 0 ? (
            <EmptyState title="No leads in this range" />
          ) : (
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Source</th>
                  <th scope="col" className={report.numeric}>
                    Leads
                  </th>
                  <th scope="col" className={report.numeric}>
                    Won
                  </th>
                  <th scope="col" className={report.numeric}>
                    Lost
                  </th>
                  <th scope="col" className={report.numeric}>
                    Win rate
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.leads.bySource.map((row) => (
                  <tr key={row.source}>
                    <td>{label(row.source)}</td>
                    <td className={report.numeric}>{formatCount(row.leads)}</td>
                    <td className={report.numeric}>{formatCount(row.won)}</td>
                    <td className={report.numeric}>{formatCount(row.lost)}</td>
                    <td className={report.numeric}>{formatRate(row.winRate)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>
      <div className={report.grid2}>
        <Card title="Enquiry sources" description="Website enquiries without a CRM record count as Website.">
          {data.enquiries.bySource.length === 0 ? (
            <EmptyState title="No enquiries in this range" />
          ) : (
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Source</th>
                  <th scope="col" className={report.numeric}>
                    Enquiries
                  </th>
                  <th scope="col" className={report.numeric}>
                    Became leads
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.enquiries.bySource.map((row) => (
                  <tr key={row.source}>
                    <td>{label(row.source)}</td>
                    <td className={report.numeric}>{formatCount(row.enquiries)}</td>
                    <td className={report.numeric}>{formatCount(row.convertedToLead)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
        <Card title="Follow-ups due in the range">
          <dl className={styles.definition}>
            <dt>Due</dt>
            <dd>{formatCount(data.followUps.due)}</dd>
            <dt>Done on time</dt>
            <dd>{formatCount(data.followUps.doneOnTime)}</dd>
            <dt>Done late</dt>
            <dd>{formatCount(data.followUps.doneLate)}</dd>
            <dt>Overdue (still open)</dt>
            <dd>{formatCount(data.followUps.overdue)}</dd>
            <dt>Not yet due</dt>
            <dd>{formatCount(data.followUps.upcoming)}</dd>
            <dt>Cancelled</dt>
            <dd>{formatCount(data.followUps.cancelled)}</dd>
          </dl>
        </Card>
      </div>
      <Card
        title="Sales executives"
        description="Leads assigned to each person and created in the range; their follow-ups due in the range."
      >
        {data.executives.length === 0 ? (
          <EmptyState title="No assigned leads or follow-ups in this range" />
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Staff member</th>
                  <th scope="col" className={report.numeric}>
                    Leads
                  </th>
                  <th scope="col" className={report.numeric}>
                    Won
                  </th>
                  <th scope="col" className={report.numeric}>
                    Lost
                  </th>
                  <th scope="col" className={report.numeric}>
                    Win rate
                  </th>
                  <th scope="col" className={report.numeric}>
                    Follow-ups due
                  </th>
                  <th scope="col" className={report.numeric}>
                    On time
                  </th>
                  <th scope="col" className={report.numeric}>
                    Overdue
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.executives.map((row) => (
                  <tr key={row.staffId}>
                    <td>{row.name}</td>
                    <td className={report.numeric}>{formatCount(row.leads)}</td>
                    <td className={report.numeric}>{formatCount(row.won)}</td>
                    <td className={report.numeric}>{formatCount(row.lost)}</td>
                    <td className={report.numeric}>{formatRate(row.winRate)}</td>
                    <td className={report.numeric}>{formatCount(row.followUps.due)}</td>
                    <td className={report.numeric}>{formatRate(row.followUps.onTimeRate)}</td>
                    <td className={report.numeric}>{formatCount(row.followUps.overdue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}

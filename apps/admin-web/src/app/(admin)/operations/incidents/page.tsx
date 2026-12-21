import Link from "next/link";

import { AccessDeniedState, Badge, Card, EmptyState, ErrorState, PageHeader } from "@/components/ui";
import { oneOf, paramReader } from "@/lib/api/crm-form";
import {
  INCIDENT_SEVERITIES,
  INCIDENT_STATUSES,
  type IncidentRow,
  label,
  options,
  toneOf,
} from "@/lib/api/crm-types";
import { loadPage } from "@/lib/api/staff-admin";
import { formatDateTime, type PageMeta } from "@/lib/api/staff-types";
import { requirePermission } from "@/lib/auth/session";

import styles from "../../content.module.css";

export const metadata = { title: "Incidents" };

const PATH = "/operations/incidents";

export default async function IncidentsPage({ searchParams }: PageProps<"/operations/incidents">) {
  const { allowed } = await requirePermission("operations.read", PATH);
  if (!allowed) return <AccessDeniedState permission="operations.read" />;

  const text = paramReader(await searchParams);
  const status = oneOf(text("status"), INCIDENT_STATUSES);
  const severity = oneOf(text("severity"), INCIDENT_SEVERITIES);
  const page = Math.max(1, Number.parseInt(text("page") || "1", 10) || 1);
  const filters = { ...(status ? { status } : {}), ...(severity ? { severity } : {}) };
  const list = await loadPage<IncidentRow[]>(
    `/admin/operations/incidents?${new URLSearchParams({ ...filters, page: String(page), pageSize: "50" })}`,
    PATH,
  );
  if (list.kind === "denied") return <AccessDeniedState permission="operations.read" />;
  if (list.kind === "error") return <ErrorState reference={list.failure.requestId} />;
  const meta = list.meta as PageMeta | undefined;
  const pageLink = (target: number) => `${PATH}?${new URLSearchParams({ ...filters, page: String(target) })}`;

  return (
    <>
      <PageHeader
        eyebrow="Event Management"
        title="Incidents"
        description="Safety, guest, vendor and equipment incidents across the projects you can see. Report and resolve them on the project."
      />
      <Card>
        <form className={styles.filters} method="get">
          <label>
            Status
            <select name="status" defaultValue={status}>
              {options(INCIDENT_STATUSES, "Any").map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Severity
            <select name="severity" defaultValue={severity}>
              {options(INCIDENT_SEVERITIES, "Any").map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <button type="submit">Filter</button>
        </form>
        {list.data.length === 0 ? (
          <EmptyState title="No incidents" />
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Incident</th>
                  <th scope="col">Severity</th>
                  <th scope="col">Status</th>
                  <th scope="col">Handled by</th>
                  <th scope="col">When</th>
                </tr>
              </thead>
              <tbody>
                {list.data.map((incident) => (
                  <tr key={incident.id}>
                    <td>
                      {incident.title}
                      <div className={styles.muted}>
                        {label(incident.category)} ·{" "}
                        <Link href={`/operations/${incident.project.id}`}>{incident.project.name}</Link>
                      </div>
                    </td>
                    <td>
                      <Badge tone={toneOf(incident.severity)}>{label(incident.severity)}</Badge>
                    </td>
                    <td>
                      <Badge tone={toneOf(incident.status)}>{label(incident.status)}</Badge>
                    </td>
                    <td>{incident.assignee?.fullName ?? "—"}</td>
                    <td className={styles.muted}>{formatDateTime(incident.occurredAt)}</td>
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
              Page {meta.page} of {meta.totalPages} ({meta.totalItems} incidents)
            </span>
            {page < meta.totalPages ? <Link href={pageLink(page + 1)}>Next</Link> : null}
          </nav>
        ) : null}
      </Card>
    </>
  );
}

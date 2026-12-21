import Link from "next/link";

import { createProject } from "@/app/actions/operations";
import { ActionForm } from "@/components/forms/ActionForm";
import { AccessDeniedState, Badge, Card, EmptyState, ErrorState, PageHeader } from "@/components/ui";
import { assigneesFor, oneOf, paramReader } from "@/lib/api/crm-form";
import {
  formatDay,
  INCIDENT_SEVERITIES,
  label,
  type OperationsDashboard,
  options,
  PROJECT_STATUSES,
  type ProjectSummary,
  type StartableLead,
  toneOf,
} from "@/lib/api/crm-types";
import { loadPage, staffApi } from "@/lib/api/staff-admin";
import { formatDateTime, type PageMeta } from "@/lib/api/staff-types";
import { hasPermission, requirePermission } from "@/lib/auth/session";
import { formatPrice } from "@/lib/catalogue-format";

import crm from "@/components/crm/crm.module.css";
import styles from "../content.module.css";

export const metadata = { title: "Operations" };

const PATH = "/operations";

export default async function OperationsPage({ searchParams }: PageProps<"/operations">) {
  const { session, allowed } = await requirePermission("operations.read", PATH);
  if (!allowed) return <AccessDeniedState permission="operations.read" />;

  const text = paramReader(await searchParams);
  const q = text("q");
  const status = oneOf(text("status"), PROJECT_STATUSES);
  const mine = text("mine") === "true" ? "true" : "";
  const page = Math.max(1, Number.parseInt(text("page") || "1", 10) || 1);
  const filters = { ...(q ? { q } : {}), ...(status ? { status } : {}), ...(mine ? { mine } : {}) };

  const canManage = hasPermission(session, "operations.manage");
  const [list, dashboard, startable, managers] = await Promise.all([
    loadPage<ProjectSummary[]>(
      `/admin/operations/projects?${new URLSearchParams({ ...filters, page: String(page), pageSize: "25" })}`,
      PATH,
    ),
    staffApi<OperationsDashboard>("/admin/operations/dashboard"),
    canManage ? staffApi<StartableLead[]>("/admin/operations/startable-leads") : null,
    canManage ? assigneesFor(session, "operations.manage") : null,
  ]);
  if (list.kind === "denied") return <AccessDeniedState permission="operations.read" />;
  if (list.kind === "error") return <ErrorState reference={list.failure.requestId} />;
  const meta = list.meta as PageMeta | undefined;
  const pageLink = (target: number) => `${PATH}?${new URLSearchParams({ ...filters, page: String(target) })}`;
  const stats = dashboard.ok ? dashboard.data : null;
  const leads = startable?.ok ? startable.data : [];

  return (
    <>
      <PageHeader
        eyebrow="Event Management"
        title="Managed-event operations"
        description="Projects for won leads: team, tasks, run sheet, budget, expenses and incidents. Budgets and expenses are records only; no payments are made here."
      />
      <div className={styles.stack}>
        {stats ? (
          <Card title="Overview" description="Across the projects you can see.">
            <dl className={crm.stats}>
              {["PLANNING", "CONFIRMED", "IN_PROGRESS"].map((key) => (
                <div key={key}>
                  <dt>{label(key)}</dt>
                  <dd>{stats.byStatus[key] ?? 0}</dd>
                </div>
              ))}
              <div>
                <dt>Overdue tasks</dt>
                <dd>{stats.overdueTasks}</dd>
              </div>
              <div>
                <dt>Open incidents</dt>
                <dd>
                  {INCIDENT_SEVERITIES.reduce(
                    (sum, key) => sum + (stats.openIncidentsBySeverity[key] ?? 0),
                    0,
                  )}
                </dd>
              </div>
              <div>
                <dt>Active budget</dt>
                <dd>{formatPrice(stats.activeBudget.estimateMinor)}</dd>
              </div>
              <div>
                <dt>Recorded spend</dt>
                <dd>{formatPrice(stats.activeBudget.spentMinor)}</dd>
              </div>
            </dl>
            {stats.upcoming.length > 0 ? (
              <>
                <h3>Coming up</h3>
                <ul className={crm.list}>
                  {stats.upcoming.map((project) => (
                    <li key={project.id}>
                      <Link href={`/operations/${project.id}`}>{project.name}</Link>{" "}
                      <Badge tone={toneOf(project.status)}>{label(project.status)}</Badge>
                      <div className={crm.muted}>
                        {formatDateTime(project.startsAt)} ·{" "}
                        {[project.venue, project.city].filter(Boolean).join(", ") || "Venue to be decided"}
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
          </Card>
        ) : null}
        <Card title="Projects">
          <form className={styles.filters} method="get">
            <label>
              Search
              <input name="q" defaultValue={q} placeholder="Name, venue, city" maxLength={100} />
            </label>
            <label>
              Status
              <select name="status" defaultValue={status}>
                {options(PROJECT_STATUSES, "Any").map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Whose
              <select name="mine" defaultValue={mine}>
                <option value="">All I can see</option>
                <option value="true">Mine (manager or team)</option>
              </select>
            </label>
            <button type="submit">Filter</button>
          </form>
          {list.data.length === 0 ? (
            <EmptyState title="No projects" description="A project is started from a won lead." />
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">Project</th>
                    <th scope="col">Status</th>
                    <th scope="col">Starts</th>
                    <th scope="col">Manager</th>
                    <th scope="col">Open tasks / incidents</th>
                  </tr>
                </thead>
                <tbody>
                  {list.data.map((project) => (
                    <tr key={project.id}>
                      <td>
                        <Link href={`/operations/${project.id}`}>{project.name}</Link>
                        <div className={styles.muted}>
                          {[project.venue, project.city].filter(Boolean).join(", ")}
                        </div>
                      </td>
                      <td>
                        <Badge tone={toneOf(project.status)}>{label(project.status)}</Badge>
                      </td>
                      <td className={styles.muted}>{formatDateTime(project.startsAt)}</td>
                      <td>{project.manager?.fullName ?? "—"}</td>
                      <td>
                        {project.taskCount} / {project.incidentCount}
                      </td>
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
                Page {meta.page} of {meta.totalPages} ({meta.totalItems} projects)
              </span>
              {page < meta.totalPages ? <Link href={pageLink(page + 1)}>Next</Link> : null}
            </nav>
          ) : null}
        </Card>
        {canManage ? (
          <Card
            title="Start a project"
            description="From a won lead that has no project yet. Its requirements are shown on the project."
          >
            {leads.length === 0 ? (
              <EmptyState title="No won leads waiting" />
            ) : (
              <ActionForm
                action={createProject}
                submitLabel="Start project"
                layout="grid"
                fields={[
                  {
                    name: "leadId",
                    label: "Won lead",
                    type: "select",
                    required: true,
                    options: [
                      { value: "", label: "Choose" },
                      ...leads.map((lead) => ({
                        value: lead.id,
                        label: `${lead.title} (${lead.customerName}, ${formatDay(lead.eventDate)})`,
                      })),
                    ],
                  },
                  {
                    name: "name",
                    label: "Project name",
                    maxLength: 160,
                    hint: "Defaults to the lead's title.",
                  },
                  ...(managers
                    ? [
                        {
                          name: "managerId",
                          label: "Manager",
                          type: "select" as const,
                          options: [
                            { value: "", label: "Me" },
                            ...managers.map((s) => ({ value: s.id, label: s.fullName })),
                          ],
                        },
                      ]
                    : []),
                  { name: "startsAt", label: "Starts", type: "datetime-local" },
                  { name: "endsAt", label: "Ends", type: "datetime-local" },
                  { name: "venue", label: "Venue", maxLength: 200 },
                  { name: "city", label: "City", maxLength: 120 },
                  { name: "guestCount", label: "Guests", inputMode: "numeric" },
                ]}
              />
            )}
          </Card>
        ) : null}
      </div>
    </>
  );
}

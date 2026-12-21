import Link from "next/link";

import {
  addBudgetLine,
  addExpense,
  addMember,
  addRunSheetItem,
  addTask,
  markRunSheetItem,
  removeMember,
  removeRunSheetItem,
  reportIncident,
  setProjectStatus,
  setTaskStatus,
  updateIncident,
  updateProject,
  voidExpense,
} from "@/app/actions/operations";
import { ActivityPanel } from "@/components/crm/ActivityPanel";
import { RecordsPanel } from "@/components/crm/RecordsPanel";
import { ActionForm } from "@/components/forms/ActionForm";
import { hidden } from "@/components/forms/fields";
import { AccessDeniedState, Badge, Card, EmptyState, ErrorState, PageHeader } from "@/components/ui";
import { assigneesFor, ZONE } from "@/lib/api/crm-form";
import {
  type ActivityResponse,
  formatDay,
  INCIDENT_CATEGORIES,
  INCIDENT_NEXT,
  INCIDENT_SEVERITIES,
  label,
  options,
  PROJECT_NEXT,
  type ProjectDetail,
  REQUIREMENT_CATEGORIES,
  RUN_SHEET_KINDS,
  TASK_PRIORITIES,
  TASK_STATUSES,
  toneOf,
} from "@/lib/api/crm-types";
import { loadPage, staffApi } from "@/lib/api/staff-admin";
import { formatDateTime } from "@/lib/api/staff-types";
import { hasPermission, requirePermission } from "@/lib/auth/session";
import { formatPrice, isoToZonedLocal } from "@/lib/catalogue-format";

import crm from "@/components/crm/crm.module.css";
import styles from "../../content.module.css";

export const metadata = { title: "Project" };

export default async function ProjectPage({ params }: PageProps<"/operations/[id]">) {
  const { id } = await params;
  const path = `/operations/${id}`;
  const { session, allowed } = await requirePermission("operations.read", path);
  if (!allowed) return <AccessDeniedState permission="operations.read" />;

  const result = await loadPage<ProjectDetail>(`/admin/operations/projects/${id}`, path);
  if (result.kind === "denied") return <AccessDeniedState permission="operations.read" />;
  if (result.kind === "error") return <ErrorState reference={result.failure.requestId} />;
  const project = result.data;

  const canManage = hasPermission(session, "operations.manage");
  const closed = project.status === "COMPLETED" || project.status === "CANCELLED";
  const editable = canManage && !closed;
  const canReport = hasPermission(session, "operations.incidents.report") && project.status !== "CANCELLED";
  const [activity, staff] = await Promise.all([
    staffApi<ActivityResponse>(`/admin/operations/projects/${id}/activity`),
    canManage ? assigneesFor(session, "operations.manage") : null,
  ]);
  // Work can go to the manager or a team member (apps/api checks the same rule).
  const team = [
    ...(project.manager
      ? [{ value: project.manager.id, label: `${project.manager.fullName ?? "Manager"} (manager)` }]
      : []),
    ...project.team.map((member) => ({
      value: member.staff.id,
      label: member.staff.fullName ?? "Staff member",
    })),
  ];
  const teamIds = new Set([project.manager?.id, ...project.team.map((m) => m.staff.id)]);
  const pid = hidden("id", project.id);
  const totals = project.budget.totals;

  return (
    <>
      <PageHeader
        eyebrow="Event Management · Project"
        title={project.name}
        description={`${project.lead.customerName ?? "Customer"} · ${formatDateTime(project.startsAt)}${project.venue ? ` · ${project.venue}` : ""}`}
      />
      <div className={styles.columns}>
        <div className={styles.stack}>
          <Card title="Project">
            <div className={styles.badges}>
              <Badge tone={toneOf(project.status)}>{label(project.status)}</Badge>
            </div>
            <dl className={styles.definition}>
              <dt>Manager</dt>
              <dd>{project.manager?.fullName ?? "—"}</dd>
              <dt>From lead</dt>
              <dd>
                {hasPermission(session, "leads.read") ? (
                  <Link href={`/crm/leads/${project.lead.id}`}>{project.lead.title ?? "Open the lead"}</Link>
                ) : (
                  (project.lead.title ?? "—")
                )}
              </dd>
              <dt>When</dt>
              <dd>
                {formatDateTime(project.startsAt)} to {formatDateTime(project.endsAt)}
              </dd>
              <dt>Where</dt>
              <dd>{[project.venue, project.city].filter(Boolean).join(", ") || "—"}</dd>
              <dt>Guests</dt>
              <dd>{project.guestCount ?? "—"}</dd>
              {project.cancelledReason ? (
                <>
                  <dt>Cancelled because</dt>
                  <dd>{project.cancelledReason}</dd>
                </>
              ) : null}
            </dl>
            {project.summary ? <p className={crm.preLine}>{project.summary}</p> : null}
          </Card>

          <Card title="Requirements" description="Collected on the lead during sales.">
            {project.requirements.length === 0 ? (
              <EmptyState title="No requirements recorded" />
            ) : (
              <ul className={crm.list}>
                {project.requirements.map((item, index) => (
                  <li key={index}>
                    <strong>{label(item.category)}</strong> {item.description}
                    {item.quantity ? ` × ${item.quantity}` : ""}{" "}
                    <Badge tone={toneOf(item.status)}>{label(item.status)}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Tasks">
            {project.tasks.length === 0 ? (
              <EmptyState title="No tasks yet" />
            ) : (
              <ul className={crm.list}>
                {project.tasks.map((task) => (
                  <li key={task.id}>
                    <strong>{task.title}</strong>{" "}
                    <Badge tone={toneOf(task.status)}>{label(task.status)}</Badge>{" "}
                    <Badge tone={toneOf(task.priority)}>{label(task.priority)}</Badge>
                    {task.overdue ? <Badge tone="danger">Overdue</Badge> : null}
                    <div className={crm.muted}>
                      {task.assignee?.fullName ?? "Unassigned"} · due {formatDateTime(task.dueAt)}
                    </div>
                    {task.description ? <div>{task.description}</div> : null}
                    {(canManage || task.assignee?.id === session.user.id) && !closed ? (
                      <ActionForm
                        action={setTaskStatus}
                        submitLabel="Update"
                        variant="secondary"
                        layout="inline"
                        fields={[
                          pid,
                          hidden("taskId", task.id),
                          hidden("version", String(task.version)),
                          {
                            name: "status",
                            label: "Status",
                            type: "select",
                            options: options(TASK_STATUSES),
                            defaultValue: task.status,
                          },
                        ]}
                      />
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
            {editable ? (
              <details className={styles.details}>
                <summary>Add a task</summary>
                <ActionForm
                  action={addTask}
                  submitLabel="Add task"
                  fields={[
                    pid,
                    { name: "title", label: "Task", required: true, maxLength: 160 },
                    {
                      name: "assigneeId",
                      label: "Assign to",
                      type: "select",
                      options: [{ value: "", label: "Unassigned" }, ...team],
                      hint: "The manager or a team member; add people to the team first.",
                    },
                    { name: "dueAt", label: "Due", type: "datetime-local" },
                    {
                      name: "priority",
                      label: "Priority",
                      type: "select",
                      options: options(TASK_PRIORITIES),
                      defaultValue: "MEDIUM",
                    },
                    { name: "description", label: "Details", type: "textarea", maxLength: 2000 },
                  ]}
                />
              </details>
            ) : null}
          </Card>

          <Card title="Run sheet" description="The event-day schedule, in India time.">
            {project.runSheet.length === 0 ? (
              <EmptyState title="Nothing scheduled yet" />
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th scope="col">Time</th>
                      <th scope="col">What</th>
                      <th scope="col">Owner</th>
                      <th scope="col">Done</th>
                    </tr>
                  </thead>
                  <tbody>
                    {project.runSheet.map((item) => (
                      <tr key={item.id}>
                        <td className={styles.muted}>
                          {formatDateTime(item.startsAt)}
                          {item.endsAt ? ` to ${formatDateTime(item.endsAt)}` : ""}
                        </td>
                        <td>
                          {item.kind === "MILESTONE" ? <strong>{item.title}</strong> : item.title}
                          <div className={styles.muted}>
                            {[item.location, item.notes].filter(Boolean).join(" · ")}
                          </div>
                        </td>
                        <td>{item.owner?.fullName ?? "—"}</td>
                        <td>
                          {editable ? (
                            <div className={styles.actionsRow}>
                              <ActionForm
                                action={markRunSheetItem}
                                submitLabel={item.done ? "Reopen" : "Done"}
                                variant="secondary"
                                fields={[
                                  pid,
                                  hidden("itemId", item.id),
                                  hidden("done", item.done ? "false" : "true"),
                                ]}
                              />
                              <ActionForm
                                action={removeRunSheetItem}
                                submitLabel="Remove"
                                variant="danger"
                                confirmMessage="Remove this run-sheet entry?"
                                fields={[pid, hidden("itemId", item.id)]}
                              />
                            </div>
                          ) : item.done ? (
                            "Yes"
                          ) : (
                            "No"
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {editable ? (
              <details className={styles.details}>
                <summary>Add to the run sheet</summary>
                <ActionForm
                  action={addRunSheetItem}
                  submitLabel="Add"
                  layout="grid"
                  fields={[
                    pid,
                    { name: "title", label: "What", required: true, maxLength: 160 },
                    {
                      name: "kind",
                      label: "Kind",
                      type: "select",
                      options: options(RUN_SHEET_KINDS),
                      defaultValue: "CUE",
                    },
                    { name: "startsAt", label: "Starts", type: "datetime-local", required: true },
                    { name: "endsAt", label: "Ends", type: "datetime-local" },
                    { name: "location", label: "Location", maxLength: 160 },
                    {
                      name: "ownerId",
                      label: "Owner",
                      type: "select",
                      options: [{ value: "", label: "None" }, ...team],
                    },
                    { name: "notes", label: "Notes", type: "textarea", maxLength: 1000 },
                  ]}
                />
              </details>
            ) : null}
          </Card>

          <Card
            title="Budget and expenses"
            description="Estimates against recorded spend, in rupees. Records only."
          >
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">Category</th>
                    <th scope="col">Estimate</th>
                    <th scope="col">Spent</th>
                    <th scope="col">Remaining</th>
                  </tr>
                </thead>
                <tbody>
                  {project.budget.byCategory.map((row) => (
                    <tr key={row.category}>
                      <td>{label(row.category)}</td>
                      <td className={crm.number}>{formatPrice(row.estimateMinor)}</td>
                      <td className={crm.number}>{formatPrice(row.spentMinor)}</td>
                      <td className={`${crm.number} ${row.varianceMinor < 0 ? crm.overBudget : ""}`}>
                        {row.varianceMinor < 0 ? "−" : ""}
                        {formatPrice(Math.abs(row.varianceMinor))}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <th scope="row">Total</th>
                    <td className={crm.number}>{formatPrice(totals.estimateMinor)}</td>
                    <td className={crm.number}>{formatPrice(totals.spentMinor)}</td>
                    <td className={`${crm.number} ${totals.varianceMinor < 0 ? crm.overBudget : ""}`}>
                      {totals.varianceMinor < 0 ? "−" : ""}
                      {formatPrice(Math.abs(totals.varianceMinor))}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
            {project.budget.lines.length > 0 ? (
              <details className={styles.details}>
                <summary>Budget lines ({project.budget.lines.length})</summary>
                <ul className={crm.list}>
                  {project.budget.lines.map((line) => (
                    <li key={line.id}>
                      {label(line.category)}: {line.description} · {formatPrice(line.estimateMinor)}
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
            <h3>Expenses</h3>
            {project.expenses.length === 0 ? (
              <EmptyState title="No expenses recorded" />
            ) : (
              <ul className={crm.list}>
                {project.expenses.map((expense) => (
                  <li key={expense.id}>
                    <strong>{formatPrice(expense.amountMinor)}</strong> {label(expense.category)}:{" "}
                    {expense.description}{" "}
                    {expense.status === "VOID" ? <Badge tone="danger">Void</Badge> : null}
                    <div className={crm.muted}>
                      {formatDay(expense.incurredOn)}
                      {expense.vendorName ? ` · ${expense.vendorName}` : ""}
                      {expense.invoiceRef ? ` · invoice ${expense.invoiceRef}` : ""} · recorded by{" "}
                      {expense.recordedBy?.fullName ?? "a former staff member"}
                      {expense.voidReason ? ` · voided: ${expense.voidReason}` : ""}
                    </div>
                    {canManage && expense.status === "RECORDED" ? (
                      <details className={crm.inlineDetails}>
                        <summary>Void</summary>
                        <ActionForm
                          action={voidExpense}
                          submitLabel="Void expense"
                          variant="danger"
                          fields={[
                            pid,
                            hidden("expenseId", expense.id),
                            { name: "reason", label: "Reason", required: true, maxLength: 500 },
                          ]}
                        />
                      </details>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
            {canManage && project.status !== "CANCELLED" ? (
              <div className={styles.actionsRow}>
                {!closed ? (
                  <details className={styles.details}>
                    <summary>Add a budget line</summary>
                    <ActionForm
                      action={addBudgetLine}
                      submitLabel="Add"
                      fields={[
                        pid,
                        {
                          name: "category",
                          label: "Category",
                          type: "select",
                          required: true,
                          options: options(REQUIREMENT_CATEGORIES, "Choose"),
                        },
                        { name: "description", label: "Description", required: true, maxLength: 300 },
                        { name: "estimate", label: "Estimate (₹)", required: true, inputMode: "numeric" },
                      ]}
                    />
                  </details>
                ) : null}
                <details className={styles.details}>
                  <summary>Record an expense</summary>
                  <ActionForm
                    action={addExpense}
                    submitLabel="Record"
                    fields={[
                      pid,
                      {
                        name: "category",
                        label: "Category",
                        type: "select",
                        required: true,
                        options: options(REQUIREMENT_CATEGORIES, "Choose"),
                      },
                      {
                        name: "budgetLineId",
                        label: "Budget line",
                        type: "select",
                        options: [
                          { value: "", label: "None" },
                          ...project.budget.lines.map((line) => ({
                            value: line.id,
                            label: `${label(line.category)}: ${line.description}`,
                          })),
                        ],
                      },
                      { name: "description", label: "Description", required: true, maxLength: 300 },
                      { name: "amount", label: "Amount (₹)", required: true, inputMode: "numeric" },
                      { name: "incurredOn", label: "Date", type: "date", required: true },
                      { name: "vendorName", label: "Vendor", maxLength: 160 },
                      { name: "invoiceRef", label: "Invoice reference", maxLength: 80 },
                    ]}
                  />
                </details>
              </div>
            ) : null}
          </Card>

          <Card title="Incidents">
            {project.incidents.length === 0 ? (
              <EmptyState title="No incidents reported" />
            ) : (
              <ul className={crm.list}>
                {project.incidents.map((incident) => (
                  <li key={incident.id}>
                    <strong>{incident.title}</strong>{" "}
                    <Badge tone={toneOf(incident.severity)}>{label(incident.severity)}</Badge>{" "}
                    <Badge tone={toneOf(incident.status)}>{label(incident.status)}</Badge>
                    <div className={crm.muted}>
                      {label(incident.category)} · {formatDateTime(incident.occurredAt)}
                      {incident.location ? ` · ${incident.location}` : ""} · reported by{" "}
                      {incident.reportedBy?.fullName ?? "a former staff member"}
                      {incident.assignee ? ` · handled by ${incident.assignee.fullName}` : ""}
                    </div>
                    <div className={crm.preLine}>{incident.description}</div>
                    {incident.resolution ? <div>Resolution: {incident.resolution}</div> : null}
                    {canManage && INCIDENT_NEXT[incident.status].length > 0 ? (
                      <details className={crm.inlineDetails}>
                        <summary>Update</summary>
                        <ActionForm
                          action={updateIncident}
                          submitLabel="Save"
                          variant="secondary"
                          fields={[
                            pid,
                            hidden("incidentId", incident.id),
                            hidden("version", String(incident.version)),
                            {
                              name: "status",
                              label: "Status",
                              type: "select",
                              options: options(INCIDENT_NEXT[incident.status], "Unchanged"),
                            },
                            {
                              name: "severity",
                              label: "Severity",
                              type: "select",
                              options: options(INCIDENT_SEVERITIES),
                              defaultValue: incident.severity,
                            },
                            {
                              name: "assigneeId",
                              label: "Handled by",
                              type: "select",
                              defaultValue: incident.assignee?.id ?? "",
                              options: [{ value: "", label: "Nobody yet" }, ...team],
                            },
                            {
                              name: "resolution",
                              label: "Resolution",
                              type: "textarea",
                              maxLength: 5000,
                              defaultValue: incident.resolution ?? "",
                              hint: "Required to resolve.",
                            },
                          ]}
                        />
                      </details>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
            {canReport ? (
              <details className={styles.details}>
                <summary>Report an incident</summary>
                <ActionForm
                  action={reportIncident}
                  submitLabel="Report"
                  fields={[
                    pid,
                    { name: "title", label: "Title", required: true, maxLength: 160 },
                    {
                      name: "category",
                      label: "Category",
                      type: "select",
                      required: true,
                      options: options(INCIDENT_CATEGORIES, "Choose"),
                    },
                    {
                      name: "severity",
                      label: "Severity",
                      type: "select",
                      required: true,
                      options: options(INCIDENT_SEVERITIES),
                      defaultValue: "MEDIUM",
                    },
                    { name: "occurredAt", label: "When", type: "datetime-local", required: true },
                    { name: "location", label: "Where", maxLength: 160 },
                    {
                      name: "description",
                      label: "What happened",
                      type: "textarea",
                      required: true,
                      maxLength: 5000,
                    },
                  ]}
                />
              </details>
            ) : null}
          </Card>

          <RecordsPanel subjectType="project" subjectId={project.id} path={path} canWrite={canManage} />
          {activity.ok ? <ActivityPanel entries={activity.data.audit} /> : null}
        </div>

        <div className={styles.stack}>
          {canManage && PROJECT_NEXT[project.status].length > 0 ? (
            <Card title="Status">
              <ActionForm
                action={setProjectStatus}
                submitLabel="Change status"
                fields={[
                  pid,
                  hidden("version", String(project.version)),
                  {
                    name: "status",
                    label: "New status",
                    type: "select",
                    required: true,
                    options: options(PROJECT_NEXT[project.status], "Choose"),
                  },
                  {
                    name: "reason",
                    label: "Reason",
                    type: "textarea",
                    maxLength: 500,
                    hint: "Required to cancel (5 to 500 characters).",
                  },
                ]}
              />
            </Card>
          ) : null}
          <Card title="Team">
            <ul className={crm.list}>
              <li>
                {project.manager?.fullName ?? "—"} <Badge tone="accent">Manager</Badge>
              </li>
              {project.team.map((member) => (
                <li key={member.staff.id}>
                  {member.staff.fullName ?? "Staff member"}
                  {member.role ? <span className={crm.muted}> · {member.role}</span> : null}
                  {editable ? (
                    <ActionForm
                      action={removeMember}
                      submitLabel="Remove"
                      variant="secondary"
                      confirmMessage="Remove this person from the team?"
                      fields={[pid, hidden("staffId", member.staff.id)]}
                    />
                  ) : null}
                </li>
              ))}
            </ul>
            {editable && staff ? (
              <ActionForm
                action={addMember}
                submitLabel="Add to team"
                variant="secondary"
                fields={[
                  pid,
                  {
                    name: "staffId",
                    label: "Staff member",
                    type: "select",
                    required: true,
                    options: [
                      { value: "", label: "Choose" },
                      ...staff
                        .filter((s) => !teamIds.has(s.id))
                        .map((s) => ({ value: s.id, label: s.fullName })),
                    ],
                  },
                  { name: "role", label: "Role", maxLength: 80, placeholder: "E.g. Decor lead" },
                ]}
              />
            ) : null}
          </Card>
          {editable ? (
            <Card title="Edit project">
              <ActionForm
                action={updateProject}
                submitLabel="Save"
                variant="secondary"
                fields={[
                  pid,
                  hidden("version", String(project.version)),
                  { name: "name", label: "Name", required: true, maxLength: 160, defaultValue: project.name },
                  {
                    name: "startsAt",
                    label: "Starts",
                    type: "datetime-local",
                    defaultValue: isoToZonedLocal(project.startsAt, ZONE),
                  },
                  {
                    name: "endsAt",
                    label: "Ends",
                    type: "datetime-local",
                    defaultValue: isoToZonedLocal(project.endsAt, ZONE),
                  },
                  { name: "venue", label: "Venue", maxLength: 200, defaultValue: project.venue ?? "" },
                  { name: "city", label: "City", maxLength: 120, defaultValue: project.city ?? "" },
                  {
                    name: "guestCount",
                    label: "Guests",
                    inputMode: "numeric",
                    defaultValue: project.guestCount?.toString() ?? "",
                  },
                  {
                    name: "summary",
                    label: "Summary",
                    type: "textarea",
                    maxLength: 2000,
                    defaultValue: project.summary ?? "",
                  },
                ]}
              />
            </Card>
          ) : null}
        </div>
      </div>
    </>
  );
}

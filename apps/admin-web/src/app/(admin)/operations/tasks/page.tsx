import Link from "next/link";

import { AccessDeniedState, Badge, Card, EmptyState, ErrorState, PageHeader } from "@/components/ui";
import { oneOf, paramReader } from "@/lib/api/crm-form";
import { label, options, TASK_STATUSES, type TaskRow, toneOf } from "@/lib/api/crm-types";
import { loadPage } from "@/lib/api/staff-admin";
import { formatDateTime, type PageMeta } from "@/lib/api/staff-types";
import { requirePermission } from "@/lib/auth/session";

import styles from "../../content.module.css";

export const metadata = { title: "Tasks" };

const PATH = "/operations/tasks";

export default async function TasksPage({ searchParams }: PageProps<"/operations/tasks">) {
  const { allowed } = await requirePermission("operations.read", PATH);
  if (!allowed) return <AccessDeniedState permission="operations.read" />;

  const text = paramReader(await searchParams);
  const status = oneOf(text("status"), TASK_STATUSES);
  const assignee = oneOf(text("assignee"), ["me"]);
  const overdue = text("overdue") === "true" ? "true" : "";
  const page = Math.max(1, Number.parseInt(text("page") || "1", 10) || 1);
  const filters = {
    ...(status ? { status } : {}),
    ...(assignee ? { assignee } : {}),
    ...(overdue ? { overdue } : {}),
  };
  const list = await loadPage<TaskRow[]>(
    `/admin/operations/tasks?${new URLSearchParams({ ...filters, page: String(page), pageSize: "50" })}`,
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
        title="Tasks"
        description="Tasks across the event projects you can see. Update a task from its project."
      />
      <Card>
        <form className={styles.filters} method="get">
          <label>
            Status
            <select name="status" defaultValue={status}>
              {options(TASK_STATUSES, "Any").map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Whose
            <select name="assignee" defaultValue={assignee}>
              <option value="">Everyone</option>
              <option value="me">Mine</option>
            </select>
          </label>
          <label>
            Due
            <select name="overdue" defaultValue={overdue}>
              <option value="">Any time</option>
              <option value="true">Overdue only</option>
            </select>
          </label>
          <button type="submit">Filter</button>
        </form>
        {list.data.length === 0 ? (
          <EmptyState title="No tasks" />
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Task</th>
                  <th scope="col">Status</th>
                  <th scope="col">Assigned</th>
                  <th scope="col">Due</th>
                </tr>
              </thead>
              <tbody>
                {list.data.map((task) => (
                  <tr key={task.id}>
                    <td>
                      {task.title}
                      <div className={styles.muted}>
                        <Link href={`/operations/${task.project.id}`}>{task.project.name}</Link>
                      </div>
                    </td>
                    <td>
                      <div className={styles.badges}>
                        <Badge tone={toneOf(task.status)}>{label(task.status)}</Badge>
                        <Badge tone={toneOf(task.priority)}>{label(task.priority)}</Badge>
                        {task.overdue ? <Badge tone="danger">Overdue</Badge> : null}
                      </div>
                    </td>
                    <td>{task.assignee?.fullName ?? "Unassigned"}</td>
                    <td className={styles.muted}>{formatDateTime(task.dueAt)}</td>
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
              Page {meta.page} of {meta.totalPages} ({meta.totalItems} tasks)
            </span>
            {page < meta.totalPages ? <Link href={pageLink(page + 1)}>Next</Link> : null}
          </nav>
        ) : null}
      </Card>
    </>
  );
}

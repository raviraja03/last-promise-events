import Link from "next/link";

import { AccessDeniedState, Badge, Card, EmptyState, ErrorState, PageHeader } from "@/components/ui";
import { loadPage } from "@/lib/api/staff-admin";
import { type AuditEntry, formatDateTime, type PageMeta } from "@/lib/api/staff-types";
import { requirePermission } from "@/lib/auth/session";

import styles from "../access.module.css";

export const metadata = { title: "Audit log" };

const OUTCOME_TONE = { SUCCESS: "success", DENIED: "danger", FAILURE: "warning" } as const;
const OUTCOMES = ["SUCCESS", "DENIED", "FAILURE"] as const;

export default async function AuditPage({ searchParams }: PageProps<"/access/audit">) {
  const { allowed } = await requirePermission("audit.read", "/access/audit");
  if (!allowed) return <AccessDeniedState permission="audit.read" />;
  const params = await searchParams;
  const text = (name: string) =>
    typeof params[name] === "string" ? (params[name] as string).trim().slice(0, 100) : "";
  const action = text("action");
  const targetId = text("targetId");
  const outcome = (OUTCOMES as readonly string[]).includes(text("outcome")) ? text("outcome") : "";
  const page = Math.max(1, Number.parseInt(text("page") || "1", 10) || 1);
  const filters = {
    ...(action ? { action } : {}),
    ...(targetId ? { targetId } : {}),
    ...(outcome ? { outcome } : {}),
  };
  const result = await loadPage<AuditEntry[]>(
    `/admin/audit-logs?${new URLSearchParams({ ...filters, page: String(page), pageSize: "50" })}`,
    "/access/audit",
  );
  if (result.kind === "denied") return <AccessDeniedState permission="audit.read" />;
  if (result.kind === "error") return <ErrorState reference={result.failure.requestId} />;
  const meta = result.meta as PageMeta | undefined;
  const pageLink = (target: number) =>
    `/access/audit?${new URLSearchParams({ ...filters, page: String(target) })}`;

  return (
    <>
      <PageHeader
        eyebrow="Staff and Access"
        title="Audit log"
        description="Append-only record of sign-ins, refusals and every access change. Secrets are redacted."
      />
      <Card>
        <form className={styles.filters} method="get">
          <label>
            Action
            <input name="action" defaultValue={action} placeholder="e.g. staff.role_assigned" />
          </label>
          <label>
            Target ID
            <input name="targetId" defaultValue={targetId} />
          </label>
          <label>
            Outcome
            <select name="outcome" defaultValue={outcome}>
              <option value="">Any</option>
              {OUTCOMES.map((value) => (
                <option key={value} value={value}>
                  {value.toLowerCase()}
                </option>
              ))}
            </select>
          </label>
          <button type="submit">Filter</button>
        </form>
        {result.data.length === 0 ? (
          <EmptyState title="No entries" description="Nothing matches these filters." />
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">When</th>
                  <th scope="col">Action</th>
                  <th scope="col">Actor</th>
                  <th scope="col">Target</th>
                  <th scope="col">Outcome</th>
                </tr>
              </thead>
              <tbody>
                {result.data.map((entry) => (
                  <tr key={entry.id}>
                    <td className={styles.muted}>{formatDateTime(entry.occurredAt)}</td>
                    <td>
                      <span className={styles.mono}>{entry.action}</span>
                      {entry.reason ? <div className={styles.muted}>{entry.reason}</div> : null}
                    </td>
                    <td>
                      {entry.actorStaffId ? (
                        <Link href={`/access/users/${entry.actorStaffId}`}>
                          {entry.actorRoleKeys.join(", ") || "staff"}
                        </Link>
                      ) : (
                        <span className={styles.muted}>system / anonymous</span>
                      )}
                    </td>
                    <td className={styles.mono}>
                      {entry.targetType}
                      {entry.targetId ? ` ${entry.targetId.slice(0, 8)}…` : ""}
                    </td>
                    <td>
                      <Badge tone={OUTCOME_TONE[entry.outcome]}>{entry.outcome.toLowerCase()}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {meta && meta.totalPages > 1 ? (
          <nav className={styles.pager} aria-label="Pages">
            {page > 1 ? <Link href={pageLink(page - 1)}>Newer</Link> : null}
            <span>
              Page {meta.page} of {meta.totalPages}
            </span>
            {page < meta.totalPages ? <Link href={pageLink(page + 1)}>Older</Link> : null}
          </nav>
        ) : null}
      </Card>
    </>
  );
}

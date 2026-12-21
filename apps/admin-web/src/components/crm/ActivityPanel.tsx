import { Card, EmptyState } from "@/components/ui";
import type { AuditEntry } from "@/lib/api/crm-types";
import { formatDateTime } from "@/lib/api/staff-types";

import styles from "./crm.module.css";

/** "lead.stage_changed" → "Stage changed". */
function describe(action: string): string {
  const verb = action.split(".").pop() ?? action;
  const text = verb.replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The audit trail of one record (newest first): who did what, when, and the recorded reason. */
export function ActivityPanel({
  entries,
  extra,
}: {
  entries: readonly AuditEntry[];
  extra?: readonly { id: string; at: string; text: string; who: string | null }[];
}) {
  const rows = [
    ...entries.map((entry) => ({
      id: `a${entry.id}`,
      at: entry.occurredAt,
      text: describe(entry.action),
      who: entry.actorName ?? (entry.actorStaffId ? "A former staff member" : "System"),
      reason: entry.reason,
    })),
    ...(extra ?? []).map((item) => ({ ...item, id: `x${item.id}`, who: item.who ?? "—", reason: null })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  return (
    <Card title="Activity" description="Every change made in the admin panel, newest first.">
      {rows.length === 0 ? (
        <EmptyState title="No activity yet" />
      ) : (
        <ol className={styles.timeline}>
          {rows.map((row) => (
            <li key={row.id}>
              <strong>{row.text}</strong> <span className={styles.muted}>by {row.who}</span>
              <div className={styles.muted}>{formatDateTime(row.at)}</div>
              {row.reason ? <div>Reason: {row.reason}</div> : null}
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

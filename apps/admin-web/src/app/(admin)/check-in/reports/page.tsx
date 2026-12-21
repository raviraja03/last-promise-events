import Link from "next/link";

import { AccessDeniedState, Badge, Card, EmptyState, ErrorState, PageHeader } from "@/components/ui";
import { loadPage } from "@/lib/api/staff-admin";
import { formatDateTime } from "@/lib/api/staff-types";
import { GATE_LABELS, type GateEvent, ticketTone } from "@/lib/api/ticket-types";
import { requirePermission } from "@/lib/auth/session";

import crm from "@/components/crm/crm.module.css";
import styles from "../../content.module.css";

export const metadata = { title: "Attendance" };

const PATH = "/check-in/reports";

const percent = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : "—");

/** Event check-in reports: events in the caller's checkin.read scope that have issued tickets. */
export default async function AttendanceReportsPage() {
  const { allowed } = await requirePermission("checkin.read", PATH);
  if (!allowed) return <AccessDeniedState permission="checkin.read" />;

  const result = await loadPage<GateEvent[]>("/admin/check-in/reports", PATH);
  if (result.kind === "denied") return <AccessDeniedState permission="checkin.read" />;
  if (result.kind === "error") return <ErrorState reference={result.failure.requestId} />;

  return (
    <>
      <PageHeader
        eyebrow="Check-in"
        title="Attendance reports"
        description="Events with issued tickets, latest first. Open an event for its attendance dashboard and check-in log."
      />
      <Card>
        {result.data.length === 0 ? (
          <EmptyState title="No events with tickets yet" />
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Event</th>
                  <th scope="col">Gate</th>
                  <th scope="col">Checked in</th>
                  <th scope="col">Issued</th>
                  <th scope="col">Attendance</th>
                </tr>
              </thead>
              <tbody>
                {result.data.map((event) => (
                  <tr key={event.id}>
                    <td>
                      <Link href={`/check-in/${event.id}/attendance`}>{event.title}</Link>
                      <div className={styles.muted}>{formatDateTime(event.startsAt)}</div>
                    </td>
                    <td>
                      <Badge tone={ticketTone(event.gate)}>{GATE_LABELS[event.gate]}</Badge>
                    </td>
                    <td className={crm.number}>{event.checkedIn}</td>
                    <td className={crm.number}>{event.issued}</td>
                    <td className={crm.number}>{percent(event.checkedIn, event.issued)}</td>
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

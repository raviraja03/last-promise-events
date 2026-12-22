import { ReportFilters } from "@/components/reports/ReportFilters";
import { AccessDeniedState, Card, EmptyState, ErrorState, PageHeader } from "@/components/ui";
import { paramReader } from "@/lib/api/crm-form";
import { EXPORT_LABELS, istToday, rangeParams, type ReportAccessInfo } from "@/lib/api/report-types";
import { loadPage } from "@/lib/api/staff-admin";
import { requirePermission } from "@/lib/auth/session";

import report from "@/components/reports/reports.module.css";
import styles from "../../content.module.css";

export const metadata = { title: "Report exports" };

const PATH = "/reports/exports";

const DESCRIPTIONS: Record<string, string> = {
  events:
    "One row per event starting in the range: capacity, sold, held, bookings, cancellations, attendance.",
  bookings:
    "One row per booking created in the range: reference, event, status, channel, tickets, times (amounts with payments access).",
  payments: "One row per payment started in the range: order reference, amount, status, capture time.",
  tickets:
    "One row per ticket issued in the range: number, booking reference, type, status, check-in time. No holder names.",
  leads:
    "One row per lead created in the range: stage, source, assignee, estimated budget. No titles or customer details.",
  "follow-ups":
    "One row per follow-up due in the range: status, assignee, due and completion times, on time or late.",
  tasks:
    "One row per project task due in the range: project, status, priority, assignee, timeliness. No titles.",
  expenses: "One row per expense incurred in the range: project, category, vendor, amount, status.",
  incidents:
    "One row per incident that occurred in the range: project, category, severity, status, hours to resolve.",
  "staff-activity":
    "One row per audited staff action in the range: time, staff member, action, target type, outcome.",
};

/**
 * CSV exports (D28.6). Every download is permission-checked and audited by apps/api, and none carries a
 * customer's name, e-mail or phone. The list shows only the exports the caller may download.
 */
export default async function ExportsPage({ searchParams }: PageProps<"/reports/exports">) {
  const { allowed } = await requirePermission("reports.export", PATH);
  if (!allowed) return <AccessDeniedState permission="reports.export" />;
  const query = rangeParams(paramReader(await searchParams));
  const info = await loadPage<ReportAccessInfo>("/admin/reports/access", PATH);
  if (info.kind === "denied") return <AccessDeniedState permission="reports.read" />;
  if (info.kind === "error") return <ErrorState reference={info.failure.requestId} />;
  const to = query.to ?? istToday();
  const from = query.from ?? addDays(to, -29);
  const search = new URLSearchParams({
    from,
    to,
    ...(query.eventId ? { eventId: query.eventId } : {}),
  }).toString();
  const eventKeys = new Set(["events", "bookings", "payments", "tickets"]);

  return (
    <>
      <PageHeader
        eyebrow="Reports"
        title="Exports"
        description="Download report records as CSV for the chosen days (India Standard Time, at most 366 days and 50,000 rows a file). Each download is recorded in the audit log. No export includes customer contact details."
      />
      <ReportFilters
        path={PATH}
        range={{ from, to, days: daysBetween(from, to), timezone: "Asia/Kolkata" }}
        events={info.data.events}
        eventId={query.eventId}
      />
      <Card title="Available exports">
        {info.data.exports.length === 0 ? (
          <EmptyState
            title="No exports available"
            description="Exports also need report access for the same area."
          />
        ) : (
          <table className={styles.table}>
            <tbody>
              {info.data.exports.map((key) => (
                <tr key={key}>
                  <th scope="row">{EXPORT_LABELS[key] ?? key}</th>
                  <td>
                    {DESCRIPTIONS[key]}
                    {query.eventId && !eventKeys.has(key) ? (
                      <div className={styles.muted}>Not tied to events: the event filter does not apply.</div>
                    ) : null}
                  </td>
                  <td className={report.numeric}>
                    <a
                      href={`/reports/download/${key}?${
                        eventKeys.has(key) ? search : new URLSearchParams({ from, to }).toString()
                      }`}
                    >
                      Download CSV
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}

function addDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
}

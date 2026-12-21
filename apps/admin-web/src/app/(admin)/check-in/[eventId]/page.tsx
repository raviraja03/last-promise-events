import Link from "next/link";
import { notFound } from "next/navigation";

import { Scanner } from "@/components/check-in/Scanner";
import { AccessDeniedState, Alert, Badge, ErrorState, PageHeader } from "@/components/ui";
import { loadPage } from "@/lib/api/staff-admin";
import { formatDateTime } from "@/lib/api/staff-types";
import { GATE_LABELS, type GateEvent, ticketTone } from "@/lib/api/ticket-types";
import { hasPermission, requirePermission } from "@/lib/auth/session";

import styles from "../../content.module.css";

export const metadata = { title: "Scanner" };

/** The gate scanner for one event (checkin.scan, for events in the caller's scope). */
export default async function ScannerPage({ params }: PageProps<"/check-in/[eventId]">) {
  const { eventId } = await params;
  const path = `/check-in/${eventId}`;
  const { session, allowed } = await requirePermission("checkin.scan", path);
  if (!allowed) return <AccessDeniedState permission="checkin.scan" />;

  // The gate list is the caller's scope: an event missing from it is out of scope (or not on today).
  const result = await loadPage<GateEvent[]>("/admin/check-in/events", path);
  if (result.kind === "denied") return <AccessDeniedState permission="checkin.scan" />;
  if (result.kind === "error") return <ErrorState reference={result.failure.requestId} />;
  const event = result.data.find((item) => item.id === eventId);
  if (!event) notFound();

  return (
    <>
      <PageHeader
        eyebrow="Check-in · Scanner"
        title={event.title}
        description={`${formatDateTime(event.startsAt)} to ${formatDateTime(event.endsAt)}`}
        actions={<Badge tone={ticketTone(event.gate)}>{GATE_LABELS[event.gate]}</Badge>}
      />
      <div className={styles.stack}>
        {event.gate !== "OPEN" ? (
          <Alert tone="warning">
            {event.gate === "NOT_OPEN"
              ? `The gate opens at ${formatDateTime(event.opensAt)}. Scans before then are refused.`
              : "The gate is closed. Scans are refused."}
          </Alert>
        ) : null}
        <Scanner eventId={event.id} />
        <p className={styles.muted}>
          Green means admit. Anything else means do not admit: send the guest to the help desk. If the network
          fails, switch to the paper list.
          {hasPermission(session, "checkin.read") ? (
            <>
              {" "}
              <Link href={`/check-in/${event.id}/attendance`}>Attendance and check-in log</Link>
            </>
          ) : null}
        </p>
      </div>
    </>
  );
}

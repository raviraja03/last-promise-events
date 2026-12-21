import Link from "next/link";

import {
  AccessDeniedState,
  Badge,
  ButtonLink,
  Card,
  EmptyState,
  ErrorState,
  PageHeader,
} from "@/components/ui";
import { loadPage } from "@/lib/api/staff-admin";
import { formatDateTime } from "@/lib/api/staff-types";
import { GATE_LABELS, type GateEvent, ticketTone } from "@/lib/api/ticket-types";
import { hasPermission, requireSession } from "@/lib/auth/session";

import crm from "@/components/crm/crm.module.css";
import styles from "../content.module.css";
import tickets from "../tickets/tickets.module.css";

export const metadata = { title: "Gate scanner" };

const PATH = "/check-in";

/** Check-in dashboard: events in the caller's scope whose gate is open or opens within a day. */
export default async function CheckInPage() {
  const session = await requireSession(PATH);
  const canScan = hasPermission(session, "checkin.scan");
  const canRead = hasPermission(session, "checkin.read");
  if (!canScan && !canRead) return <AccessDeniedState permission="checkin.scan" />;

  const result = await loadPage<GateEvent[]>("/admin/check-in/events", PATH);
  if (result.kind === "denied") return <AccessDeniedState permission="checkin.scan" />;
  if (result.kind === "error") return <ErrorState reference={result.failure.requestId} />;

  return (
    <>
      <PageHeader
        eyebrow="Check-in"
        title="Gate check-in"
        description="The gate opens 4 hours before an event starts and closes when it ends. Every scan is checked live against the server; there is no offline mode."
        actions={canRead ? <ButtonLink href="/check-in/reports">Attendance reports</ButtonLink> : undefined}
      />
      {result.data.length === 0 ? (
        <Card>
          <EmptyState
            title="No gate open today"
            description="Events you are assigned to appear here from a day before their gate opens."
          />
        </Card>
      ) : (
        <div className={styles.stack}>
          {result.data.map((event) => (
            <Card
              key={event.id}
              title={event.title}
              description={`${formatDateTime(event.startsAt)} to ${formatDateTime(event.endsAt)}`}
            >
              <div className={styles.badges}>
                <Badge tone={ticketTone(event.gate)}>{GATE_LABELS[event.gate]}</Badge>
                {event.gate === "NOT_OPEN" && event.opensAt ? (
                  <span className={styles.muted}>Opens {formatDateTime(event.opensAt)}</span>
                ) : null}
              </div>
              <dl className={crm.stats}>
                <div>
                  <dt>Checked in</dt>
                  <dd>{event.checkedIn}</dd>
                </div>
                <div>
                  <dt>Tickets issued</dt>
                  <dd>{event.issued}</dd>
                </div>
              </dl>
              <progress className={tickets.progress} max={Math.max(event.issued, 1)} value={event.checkedIn}>
                {event.checkedIn} of {event.issued}
              </progress>
              <div className={styles.actionsRow}>
                {canScan ? (
                  <ButtonLink href={`/check-in/${event.id}`} variant="primary">
                    Open scanner
                  </ButtonLink>
                ) : null}
                {canRead ? <Link href={`/check-in/${event.id}/attendance`}>Attendance</Link> : null}
              </div>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}

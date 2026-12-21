import Link from "next/link";

import { AccessDeniedState, Alert, Card, ErrorState, PageHeader } from "@/components/ui";
import { loadPage } from "@/lib/api/staff-admin";
import { qrImageSource, type TicketQr } from "@/lib/api/ticket-types";
import { requirePermission } from "@/lib/auth/session";

import styles from "../../../content.module.css";
import tickets from "../../tickets.module.css";

export const metadata = { title: "Ticket QR code" };
// The code is a bearer credential: never cache this page.
export const dynamic = "force-dynamic";

/**
 * Shows a ticket's QR code to hand to the buyer in person (tickets.qr.view, high risk). apps/api records
 * every view in the audit trail; opening this page is the view.
 */
export default async function TicketQrPage({ params }: PageProps<"/tickets/[id]/qr">) {
  const { id } = await params;
  const path = `/tickets/${id}/qr`;
  const { allowed } = await requirePermission("tickets.qr.view", path);
  if (!allowed) return <AccessDeniedState permission="tickets.qr.view" />;

  const result = await loadPage<TicketQr>(`/admin/tickets/${id}/qr`, path);
  if (result.kind === "denied") return <AccessDeniedState permission="tickets.qr.view" />;
  if (result.kind === "error") {
    return result.failure.code === "INVALID_TRANSITION" ? (
      <Alert tone="danger">This ticket is cancelled and has no QR code.</Alert>
    ) : (
      <ErrorState reference={result.failure.requestId} />
    );
  }
  const image = qrImageSource(result.data.svg);

  return (
    <>
      <PageHeader
        eyebrow="Tickets · QR code"
        title={result.data.number}
        description="Anyone holding this code can enter once. Show it only to the ticket's buyer."
      />
      <Card>
        <div className={tickets.qr}>
          {image ? (
            // eslint-disable-next-line @next/next/no-img-element -- a generated data URL, not an optimisable asset
            <img src={image} alt={`QR code for ticket ${result.data.number}`} width={320} height={320} />
          ) : (
            <Alert tone="danger">The QR code could not be displayed.</Alert>
          )}
          <p className={styles.mono}>{result.data.number}</p>
          <p className={styles.muted}>This view was recorded in the audit trail.</p>
          <Link href={`/tickets/${id}`}>Back to the ticket</Link>
        </div>
      </Card>
    </>
  );
}

import Link from "next/link";

import { proposalAction, replaceProposalItems, updateProposal } from "@/app/actions/crm";
import { ActionForm } from "@/components/forms/ActionForm";
import { type FormField, hidden } from "@/components/forms/fields";
import { AccessDeniedState, Alert, Badge, Card, EmptyState, ErrorState, PageHeader } from "@/components/ui";
import { dayValue, formatDay, label, type ProposalDetail, toneOf } from "@/lib/api/crm-types";
import { loadPage } from "@/lib/api/staff-admin";
import { formatDateTime } from "@/lib/api/staff-types";
import { hasPermission, requirePermission } from "@/lib/auth/session";
import { formatPrice, minorToRupees } from "@/lib/catalogue-format";

import crm from "@/components/crm/crm.module.css";
import styles from "../../../content.module.css";

export const metadata = { title: "Proposal" };

const BLANK_ROWS = 3;
const percent = (bp: number) => (bp / 100).toFixed(bp % 100 === 0 ? 0 : 2);

export default async function ProposalPage({ params }: PageProps<"/crm/proposals/[id]">) {
  const { id } = await params;
  const path = `/crm/proposals/${id}`;
  const { session, allowed } = await requirePermission("proposals.read", path);
  if (!allowed) return <AccessDeniedState permission="proposals.read" />;

  const result = await loadPage<ProposalDetail>(`/admin/proposals/${id}`, path);
  if (result.kind === "denied") return <AccessDeniedState permission="proposals.read" />;
  if (result.kind === "error") return <ErrorState reference={result.failure.requestId} />;
  const proposal = result.data;

  const canManage = hasPermission(session, "proposals.manage");
  const canSend = hasPermission(session, "proposals.send");
  const draft = proposal.status === "DRAFT";
  const base = [
    hidden("id", proposal.id),
    hidden("version", String(proposal.version)),
    hidden("leadId", proposal.lead.id),
  ];
  const rows = [...proposal.items, ...Array.from({ length: BLANK_ROWS }, () => null)];

  return (
    <>
      <PageHeader
        eyebrow={`CRM · Proposal #${proposal.number}`}
        title={proposal.title}
        description={`For ${proposal.customer.fullName} · lead "${proposal.lead.title}"`}
      />
      <div className={styles.columns}>
        <div className={styles.stack}>
          <Card title="Quote">
            <div className={styles.badges}>
              <Badge tone={toneOf(proposal.status)}>{label(proposal.status)}</Badge>
              <Badge>Revision {proposal.revision}</Badge>
            </div>
            <dl className={styles.definition}>
              <dt>Lead</dt>
              <dd>
                <Link href={`/crm/leads/${proposal.lead.id}`}>{proposal.lead.title}</Link> (
                {label(proposal.lead.stage)})
              </dd>
              <dt>Valid until</dt>
              <dd>{formatDay(proposal.validUntil)}</dd>
              <dt>Sent</dt>
              <dd>{proposal.sentAt ? formatDateTime(proposal.sentAt) : "Not yet"}</dd>
              {proposal.decidedAt ? (
                <>
                  <dt>Decided</dt>
                  <dd>
                    {formatDateTime(proposal.decidedAt)}
                    {proposal.decisionNote ? ` · ${proposal.decisionNote}` : ""}
                  </dd>
                </>
              ) : null}
            </dl>
            {proposal.items.length === 0 ? (
              <EmptyState title="No line items yet" />
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th scope="col">Item</th>
                      <th scope="col">Qty</th>
                      <th scope="col">Unit price</th>
                      <th scope="col">Tax</th>
                      <th scope="col">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {proposal.items.map((item) => (
                      <tr key={item.id}>
                        <td>{item.description}</td>
                        <td className={crm.number}>{item.quantity}</td>
                        <td className={crm.number}>{formatPrice(item.unitPriceMinor)}</td>
                        <td className={crm.number}>
                          {percent(item.taxRateBp)}% ({formatPrice(item.taxMinor)})
                        </td>
                        <td className={crm.number}>{formatPrice(item.subtotalMinor + item.taxMinor)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colSpan={4}>Subtotal</td>
                      <td className={crm.number}>{formatPrice(proposal.subtotalMinor)}</td>
                    </tr>
                    <tr>
                      <td colSpan={4}>Tax</td>
                      <td className={crm.number}>{formatPrice(proposal.taxMinor)}</td>
                    </tr>
                    <tr>
                      <th scope="row" colSpan={4}>
                        Total ({proposal.currency})
                      </th>
                      <td className={crm.number}>
                        <strong>{formatPrice(proposal.totalMinor)}</strong>
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
            {proposal.introduction ? <p className={crm.preLine}>{proposal.introduction}</p> : null}
            {proposal.terms ? <p className={`${crm.preLine} ${crm.muted}`}>Terms: {proposal.terms}</p> : null}
          </Card>

          {draft && canManage ? (
            <Card
              title="Line items"
              description="Prices in rupees per unit; tax as a percentage per line (e.g. 18). Totals are calculated by the server. Leave a row blank to drop it."
            >
              <ActionForm
                action={replaceProposalItems}
                submitLabel="Save line items"
                layout="grid"
                fields={[
                  ...base,
                  ...rows.flatMap((item, row): FormField[] => [
                    {
                      name: `item${row}Description`,
                      label: `Item ${row + 1}`,
                      maxLength: 300,
                      defaultValue: item?.description ?? "",
                    },
                    {
                      name: `item${row}Quantity`,
                      label: "Qty",
                      inputMode: "numeric",
                      defaultValue: item ? String(item.quantity) : "",
                    },
                    {
                      name: `item${row}Price`,
                      label: "Unit price (₹)",
                      inputMode: "numeric",
                      defaultValue: item ? minorToRupees(item.unitPriceMinor) : "",
                    },
                    {
                      name: `item${row}Tax`,
                      label: "Tax %",
                      inputMode: "numeric",
                      defaultValue: item ? percent(item.taxRateBp) : "",
                    },
                  ]),
                ]}
              />
            </Card>
          ) : null}

          {proposal.revisions.length > 0 ? (
            <Card
              title="Sent revisions"
              description="A snapshot is kept each time the proposal is marked sent."
            >
              <ol className={crm.timeline}>
                {proposal.revisions.map((revision) => (
                  <li key={revision.revision}>
                    <strong>Revision {revision.revision}</strong> · {formatPrice(revision.totalMinor)}
                    <div className={styles.muted}>
                      Sent {formatDateTime(revision.sentAt)} by{" "}
                      {revision.sentBy?.fullName ?? "a former staff member"}
                    </div>
                  </li>
                ))}
              </ol>
            </Card>
          ) : null}
        </div>

        <div className={styles.stack}>
          <Card title="Progress" description="Record what happened with the customer.">
            {proposal.status === "SENT" ? (
              <Alert tone="info">Waiting for the customer&apos;s answer.</Alert>
            ) : null}
            <div className={styles.stack}>
              {draft && canSend ? (
                <ActionForm
                  action={proposalAction}
                  submitLabel="Mark as sent"
                  confirmMessage="Mark this proposal as sent to the customer? Its line items are then fixed for this revision."
                  fields={[...base, hidden("action", "send")]}
                />
              ) : null}
              {proposal.status === "SENT" && canSend ? (
                <>
                  <ActionForm
                    action={proposalAction}
                    submitLabel="Record acceptance"
                    fields={[
                      ...base,
                      hidden("action", "accept"),
                      { name: "note", label: "Note", maxLength: 1000 },
                    ]}
                  />
                  <ActionForm
                    action={proposalAction}
                    submitLabel="Record rejection"
                    variant="danger"
                    fields={[
                      ...base,
                      hidden("action", "reject"),
                      { name: "note", label: "Note", maxLength: 1000 },
                    ]}
                  />
                </>
              ) : null}
              {(proposal.status === "SENT" || proposal.status === "REJECTED") && canManage ? (
                <ActionForm
                  action={proposalAction}
                  submitLabel="Start a new revision"
                  variant="secondary"
                  fields={[...base, hidden("action", "revise")]}
                />
              ) : null}
              {(draft || proposal.status === "SENT") && canManage ? (
                <details className={styles.details}>
                  <summary>Withdraw</summary>
                  <ActionForm
                    action={proposalAction}
                    submitLabel="Withdraw proposal"
                    variant="danger"
                    fields={[
                      ...base,
                      hidden("action", "withdraw"),
                      { name: "reason", label: "Reason", type: "textarea", required: true, maxLength: 500 },
                    ]}
                  />
                </details>
              ) : null}
            </div>
          </Card>
          {draft && canManage ? (
            <Card title="Details">
              <ActionForm
                action={updateProposal}
                submitLabel="Save"
                variant="secondary"
                fields={[
                  ...base,
                  {
                    name: "title",
                    label: "Title",
                    required: true,
                    maxLength: 160,
                    defaultValue: proposal.title,
                  },
                  {
                    name: "validUntil",
                    label: "Valid until",
                    type: "date",
                    defaultValue: dayValue(proposal.validUntil),
                    hint: "Required before sending; today or later.",
                  },
                  {
                    name: "introduction",
                    label: "Introduction",
                    type: "textarea",
                    maxLength: 5000,
                    defaultValue: proposal.introduction ?? "",
                  },
                  {
                    name: "terms",
                    label: "Terms",
                    type: "textarea",
                    maxLength: 5000,
                    defaultValue: proposal.terms ?? "",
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

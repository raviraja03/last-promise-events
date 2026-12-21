import Link from "next/link";

import {
  addInteraction,
  addRequirement,
  assignLead,
  createProposal,
  moveLead,
  removeRequirement,
  setRequirementStatus,
  updateLead,
} from "@/app/actions/crm";
import { ActivityPanel } from "@/components/crm/ActivityPanel";
import { RecordsPanel } from "@/components/crm/RecordsPanel";
import { ActionForm } from "@/components/forms/ActionForm";
import { hidden } from "@/components/forms/fields";
import { AccessDeniedState, Badge, Card, EmptyState, ErrorState, PageHeader } from "@/components/ui";
import { assigneesFor } from "@/lib/api/crm-form";
import {
  type ActivityResponse,
  dayValue,
  formatDay,
  INTERACTION_KINDS,
  label,
  type LeadDetail,
  nextStages,
  options,
  REQUIREMENT_CATEGORIES,
  REQUIREMENT_STATUSES,
  SOURCES,
  toneOf,
} from "@/lib/api/crm-types";
import { loadPage, staffApi } from "@/lib/api/staff-admin";
import { formatDateTime } from "@/lib/api/staff-types";
import { hasPermission, requirePermission } from "@/lib/auth/session";
import { formatPrice, minorToRupees } from "@/lib/catalogue-format";

import crm from "@/components/crm/crm.module.css";
import styles from "../../../content.module.css";

export const metadata = { title: "Lead" };

export default async function LeadPage({ params }: PageProps<"/crm/leads/[id]">) {
  const { id } = await params;
  const path = `/crm/leads/${id}`;
  const { session, allowed } = await requirePermission("leads.read", path);
  if (!allowed) return <AccessDeniedState permission="leads.read" />;

  const result = await loadPage<LeadDetail>(`/admin/leads/${id}`, path);
  if (result.kind === "denied") return <AccessDeniedState permission="leads.read" />;
  if (result.kind === "error") return <ErrorState reference={result.failure.requestId} />;
  const lead = result.data;

  const canUpdate = hasPermission(session, "leads.update");
  const open = lead.stage !== "WON" && lead.stage !== "LOST";
  const [activity, assignees] = await Promise.all([
    staffApi<ActivityResponse>(`/admin/leads/${id}/activity`),
    assigneesFor(session, "leads.assign", "crm.tasks.manage"),
  ]);
  const version = String(lead.version);

  return (
    <>
      <PageHeader
        eyebrow="CRM · Lead"
        title={lead.title}
        description={`${lead.customer.fullName}${lead.customer.companyName ? ` (${lead.customer.companyName})` : ""} · created ${formatDateTime(lead.createdAt)}`}
      />
      <div className={styles.columns}>
        <div className={styles.stack}>
          <Card title="Lead">
            <div className={styles.badges}>
              <Badge tone={toneOf(lead.stage)}>{label(lead.stage)}</Badge>
              <Badge>{label(lead.source)}</Badge>
            </div>
            <dl className={styles.definition}>
              <dt>Customer</dt>
              <dd>
                {hasPermission(session, "customers.read") ? (
                  <Link href={`/customers/${lead.customer.id}`}>{lead.customer.fullName}</Link>
                ) : (
                  lead.customer.fullName
                )}
                <div className={styles.muted}>
                  {[lead.customer.email, lead.customer.phone].filter(Boolean).join(" · ")}
                </div>
              </dd>
              <dt>Assigned</dt>
              <dd>{lead.assignee?.fullName ?? "Unassigned"}</dd>
              <dt>Event</dt>
              <dd>
                {lead.eventType ?? "—"} · {formatDay(lead.eventDate)} · {lead.city ?? "—"}
              </dd>
              <dt>Guests</dt>
              <dd>{lead.guestCount ?? "—"}</dd>
              <dt>Budget</dt>
              <dd>{lead.budgetMinor === null ? "—" : formatPrice(lead.budgetMinor)}</dd>
              <dt>Expected close</dt>
              <dd>{formatDay(lead.expectedCloseOn)}</dd>
              {lead.enquiryId ? (
                <>
                  <dt>From enquiry</dt>
                  <dd>
                    {hasPermission(session, "enquiries.read") ? (
                      <Link href={`/enquiries/${lead.enquiryId}`}>Open the enquiry</Link>
                    ) : (
                      "Yes"
                    )}
                  </dd>
                </>
              ) : null}
              {lead.lostReason ? (
                <>
                  <dt>Lost because</dt>
                  <dd>{lead.lostReason}</dd>
                </>
              ) : null}
            </dl>
          </Card>

          <Card
            title="Requirements"
            description="What the customer needs. Carried into the event project when won."
          >
            {lead.requirements.length === 0 ? (
              <EmptyState title="No requirements yet" />
            ) : (
              <ul className={crm.list}>
                {lead.requirements.map((item) => (
                  <li key={item.id}>
                    <strong>{label(item.category)}</strong> {item.description}
                    {item.quantity ? ` × ${item.quantity}` : ""}{" "}
                    <Badge tone={toneOf(item.status)}>{label(item.status)}</Badge>
                    {canUpdate && open ? (
                      <div className={styles.actionsRow}>
                        <ActionForm
                          action={setRequirementStatus}
                          submitLabel="Set"
                          variant="secondary"
                          layout="inline"
                          fields={[
                            hidden("id", lead.id),
                            hidden("requirementId", item.id),
                            {
                              name: "status",
                              label: "Status",
                              type: "select",
                              options: options(REQUIREMENT_STATUSES),
                              defaultValue: item.status,
                            },
                          ]}
                        />
                        <ActionForm
                          action={removeRequirement}
                          submitLabel="Remove"
                          variant="danger"
                          confirmMessage="Remove this requirement?"
                          fields={[hidden("id", lead.id), hidden("requirementId", item.id)]}
                        />
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
            {canUpdate && open ? (
              <details className={styles.details}>
                <summary>Add a requirement</summary>
                <ActionForm
                  action={addRequirement}
                  submitLabel="Add"
                  fields={[
                    hidden("id", lead.id),
                    {
                      name: "category",
                      label: "Category",
                      type: "select",
                      required: true,
                      options: options(REQUIREMENT_CATEGORIES, "Choose"),
                    },
                    {
                      name: "description",
                      label: "Description",
                      type: "textarea",
                      required: true,
                      maxLength: 1000,
                    },
                    { name: "quantity", label: "Quantity", inputMode: "numeric" },
                  ]}
                />
              </details>
            ) : null}
          </Card>

          {lead.proposals ? (
            <Card title="Proposals" description="Quotes for this lead. Amounts in rupees including tax.">
              {lead.proposals.length === 0 ? (
                <EmptyState title="No proposals yet" />
              ) : (
                <ul className={crm.list}>
                  {lead.proposals.map((proposal) => (
                    <li key={proposal.id}>
                      <Link href={`/crm/proposals/${proposal.id}`}>
                        #{proposal.number} {proposal.title}
                      </Link>{" "}
                      <Badge tone={toneOf(proposal.status)}>{label(proposal.status)}</Badge>
                      <div className={styles.muted}>
                        Revision {proposal.revision} · {formatPrice(proposal.totalMinor)} · valid until{" "}
                        {formatDay(proposal.validUntil)}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {open && hasPermission(session, "proposals.manage") ? (
                <details className={styles.details}>
                  <summary>Draft a proposal</summary>
                  <ActionForm
                    action={createProposal}
                    submitLabel="Create draft"
                    fields={[
                      hidden("leadId", lead.id),
                      {
                        name: "title",
                        label: "Title",
                        required: true,
                        maxLength: 160,
                        defaultValue: lead.title,
                      },
                      { name: "validUntil", label: "Valid until", type: "date" },
                    ]}
                  />
                </details>
              ) : null}
            </Card>
          ) : null}

          <RecordsPanel
            subjectType="lead"
            subjectId={lead.id}
            path={path}
            canWrite={canUpdate}
            assignees={hasPermission(session, "crm.tasks.manage") ? assignees : null}
          />

          <Card title="Stage history">
            <ol className={crm.timeline}>
              {lead.stageHistory.map((entry) => (
                <li key={entry.id}>
                  {entry.fromStage ? `${label(entry.fromStage)} → ` : ""}
                  <strong>{label(entry.toStage)}</strong>{" "}
                  <span className={styles.muted}>
                    by {entry.actor?.fullName ?? "a former staff member"} · {formatDateTime(entry.createdAt)}
                  </span>
                  {entry.reason ? <div>Reason: {entry.reason}</div> : null}
                </li>
              ))}
            </ol>
          </Card>
          {activity.ok ? <ActivityPanel entries={activity.data.audit} /> : null}
        </div>

        <div className={styles.stack}>
          {canUpdate && nextStages(lead.stage).length > 0 ? (
            <Card title="Move in the pipeline" description="A won lead can become a managed-event project.">
              <ActionForm
                action={moveLead}
                submitLabel="Move"
                fields={[
                  hidden("id", lead.id),
                  hidden("version", version),
                  {
                    name: "stage",
                    label: "Stage",
                    type: "select",
                    required: true,
                    options: options(nextStages(lead.stage), "Choose"),
                  },
                  {
                    name: "reason",
                    label: "Reason",
                    type: "textarea",
                    maxLength: 500,
                    hint: "Required when the lead is lost (5 to 500 characters).",
                  },
                ]}
              />
            </Card>
          ) : null}
          {hasPermission(session, "leads.assign") && assignees ? (
            <Card title="Assignment">
              <ActionForm
                action={assignLead}
                submitLabel="Assign"
                variant="secondary"
                fields={[
                  hidden("id", lead.id),
                  hidden("version", version),
                  {
                    name: "assigneeId",
                    label: "Assigned to",
                    type: "select",
                    defaultValue: lead.assignee?.id ?? "",
                    options: [
                      { value: "", label: "Unassigned" },
                      ...assignees.map((s) => ({ value: s.id, label: s.fullName })),
                    ],
                  },
                  { name: "reason", label: "Reason (optional)", maxLength: 500 },
                ]}
              />
            </Card>
          ) : null}
          {hasPermission(session, "customers.manage") ? (
            <Card title="Log an interaction" description="Calls, meetings and messages with the customer.">
              <ActionForm
                action={addInteraction}
                submitLabel="Log"
                variant="secondary"
                fields={[
                  hidden("id", lead.customer.id),
                  hidden("leadId", lead.id),
                  { name: "kind", label: "Kind", type: "select", options: options(INTERACTION_KINDS) },
                  {
                    name: "direction",
                    label: "Direction",
                    type: "select",
                    options: options(["OUTBOUND", "INBOUND"]),
                  },
                  { name: "occurredAt", label: "When", type: "datetime-local", required: true },
                  { name: "summary", label: "Summary", type: "textarea", required: true, maxLength: 2000 },
                ]}
              />
            </Card>
          ) : null}
          {canUpdate && open ? (
            <Card title="Edit lead">
              <ActionForm
                action={updateLead}
                submitLabel="Save"
                variant="secondary"
                fields={[
                  hidden("id", lead.id),
                  hidden("version", version),
                  { name: "title", label: "Title", required: true, maxLength: 160, defaultValue: lead.title },
                  {
                    name: "source",
                    label: "Source",
                    type: "select",
                    options: options(SOURCES),
                    defaultValue: lead.source,
                  },
                  {
                    name: "sourceDetail",
                    label: "Source detail",
                    maxLength: 200,
                    defaultValue: lead.sourceDetail ?? "",
                  },
                  {
                    name: "eventType",
                    label: "Event type",
                    maxLength: 120,
                    defaultValue: lead.eventType ?? "",
                  },
                  {
                    name: "eventDate",
                    label: "Event date",
                    type: "date",
                    defaultValue: dayValue(lead.eventDate),
                  },
                  { name: "city", label: "City", maxLength: 120, defaultValue: lead.city ?? "" },
                  {
                    name: "guestCount",
                    label: "Guests",
                    inputMode: "numeric",
                    defaultValue: lead.guestCount?.toString() ?? "",
                  },
                  {
                    name: "budget",
                    label: "Budget (₹)",
                    inputMode: "numeric",
                    defaultValue: lead.budgetMinor === null ? "" : minorToRupees(lead.budgetMinor),
                  },
                  {
                    name: "expectedCloseOn",
                    label: "Expected close",
                    type: "date",
                    defaultValue: dayValue(lead.expectedCloseOn),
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

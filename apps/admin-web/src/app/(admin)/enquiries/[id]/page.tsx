import Link from "next/link";

import { assignEnquiry, convertEnquiry, setEnquiryStatus, triageEnquiry } from "@/app/actions/enquiries";
import { ActivityPanel } from "@/components/crm/ActivityPanel";
import { RecordsPanel } from "@/components/crm/RecordsPanel";
import { ActionForm } from "@/components/forms/ActionForm";
import { hidden } from "@/components/forms/fields";
import { AccessDeniedState, Alert, Badge, Card, ErrorState, PageHeader } from "@/components/ui";
import { assigneesFor } from "@/lib/api/crm-form";
import {
  type ActivityResponse,
  type Duplicates,
  type EnquiryDetail,
  formatDay,
  label,
  options,
  PRIORITIES,
  SOURCES,
  toneOf,
} from "@/lib/api/crm-types";
import { loadPage, staffApi } from "@/lib/api/staff-admin";
import { formatDateTime } from "@/lib/api/staff-types";
import { hasPermission, requirePermission } from "@/lib/auth/session";

import styles from "../../content.module.css";

export const metadata = { title: "Enquiry" };

export default async function EnquiryPage({ params }: PageProps<"/enquiries/[id]">) {
  const { id } = await params;
  const path = `/enquiries/${id}`;
  const { session, allowed } = await requirePermission("enquiries.read", path);
  if (!allowed) return <AccessDeniedState permission="enquiries.read" />;

  const result = await loadPage<EnquiryDetail>(`/admin/enquiries/${id}`, path);
  if (result.kind === "denied") return <AccessDeniedState permission="enquiries.read" />;
  if (result.kind === "error") return <ErrorState reference={result.failure.requestId} />;
  const enquiry = result.data;

  const canManage = hasPermission(session, "enquiries.manage");
  const canConvert = canManage && hasPermission(session, "leads.create") && enquiry.convertible;
  const [activity, assignees, duplicates] = await Promise.all([
    staffApi<ActivityResponse>(`/admin/enquiries/${id}/activity`),
    assigneesFor(session, "enquiries.assign"),
    canConvert && hasPermission(session, "customers.read")
      ? staffApi<Duplicates>(
          `/admin/customers/duplicates?${new URLSearchParams({ email: enquiry.customerEmail, phone: enquiry.customerPhone })}`,
        )
      : null,
  ]);
  const matches = duplicates?.ok ? duplicates.data : null;
  const legacy = activity.ok ? (activity.data.statusTrail ?? []) : [];

  return (
    <>
      <PageHeader
        eyebrow={`Enquiries · ${enquiry.reference}`}
        title={enquiry.customerName}
        description={`${enquiry.eventType} in ${enquiry.eventCity} · received ${formatDateTime(enquiry.createdAt)}`}
      />
      <div className={styles.columns}>
        <div className={styles.stack}>
          <Card title="Enquiry">
            <div className={styles.badges}>
              <Badge tone={toneOf(enquiry.status)}>{label(enquiry.status)}</Badge>
              <Badge tone={toneOf(enquiry.priority)}>{label(enquiry.priority)} priority</Badge>
              <Badge>{label(enquiry.source)}</Badge>
            </div>
            {enquiry.leadId ? (
              <Alert tone="info">
                Converted to a lead. Its status now follows the lead&apos;s pipeline stage.{" "}
                {hasPermission(session, "leads.read") ? (
                  <Link href={`/crm/leads/${enquiry.leadId}`}>Open the lead</Link>
                ) : null}
              </Alert>
            ) : null}
            <dl className={styles.definition}>
              <dt>E-mail</dt>
              <dd>{enquiry.customerEmail}</dd>
              <dt>Phone</dt>
              <dd>{enquiry.customerPhone}</dd>
              <dt>Prefers</dt>
              <dd>{label(enquiry.preferredContactMethod)}</dd>
              <dt>Company</dt>
              <dd>{enquiry.companyName ?? "—"}</dd>
              <dt>Service</dt>
              <dd>{label(enquiry.serviceCategory)}</dd>
              <dt>Event date</dt>
              <dd>
                {formatDay(enquiry.eventDate)}
                {enquiry.dateFlexible ? " (flexible)" : ""}
              </dd>
              <dt>Where</dt>
              <dd>{[enquiry.eventLocation, enquiry.eventCity].filter(Boolean).join(", ")}</dd>
              <dt>Guests</dt>
              <dd>{enquiry.expectedGuests ?? "—"}</dd>
              <dt>Budget</dt>
              <dd>{label(enquiry.estimatedBudget)}</dd>
              <dt>Venue</dt>
              <dd>{label(enquiry.venueStatus)}</dd>
              <dt>Source detail</dt>
              <dd>{enquiry.sourceDetail ?? "—"}</dd>
              <dt>Assigned</dt>
              <dd>
                {enquiry.assignee?.fullName ?? "Unassigned"}
                {enquiry.assignedAt ? ` since ${formatDateTime(enquiry.assignedAt)}` : ""}
              </dd>
              {enquiry.closedReason ? (
                <>
                  <dt>Closed because</dt>
                  <dd>{enquiry.closedReason}</dd>
                </>
              ) : null}
            </dl>
            {enquiry.eventDescription ? <p className={styles.muted}>{enquiry.eventDescription}</p> : null}
            {enquiry.legacyInternalNotes ? (
              <p className={styles.muted}>Earlier internal notes: {enquiry.legacyInternalNotes}</p>
            ) : null}
          </Card>
          <RecordsPanel
            subjectType="enquiry"
            subjectId={enquiry.id}
            path={path}
            canWrite={canManage}
            assignees={hasPermission(session, "crm.tasks.manage") ? assignees : null}
          />
          {activity.ok ? (
            <ActivityPanel
              entries={activity.data.audit}
              extra={legacy.map((entry) => ({
                id: entry.id,
                at: entry.createdAt,
                text: `Status ${label(entry.previousStatus)} → ${label(entry.newStatus)}`,
                who: entry.changedBy,
              }))}
            />
          ) : null}
        </div>
        <div className={styles.stack}>
          {canConvert ? (
            <Card
              title="Convert to a lead"
              description="Creates a lead in the pipeline (stage Qualified) and links a customer profile."
            >
              {matches && (matches.matches.length > 0 || matches.hiddenCount > 0) ? (
                <Alert tone="warning">
                  {matches.matches.length > 0
                    ? `${matches.matches.length} existing profile(s) share this e-mail or phone. Choose one below to avoid a duplicate.`
                    : ""}
                  {matches.hiddenCount > 0
                    ? ` ${matches.hiddenCount} matching profile(s) are outside your access; ask a sales manager before creating a new one.`
                    : ""}
                </Alert>
              ) : null}
              <ActionForm
                action={convertEnquiry}
                submitLabel="Create lead"
                fields={[
                  hidden("id", enquiry.id),
                  hidden("version", String(enquiry.version)),
                  {
                    name: "title",
                    label: "Lead title",
                    maxLength: 160,
                    placeholder: `${enquiry.eventType} for ${enquiry.customerName}`,
                  },
                  {
                    name: "customerId",
                    label: "Customer profile",
                    type: "select",
                    options: [
                      { value: "", label: "Create from this enquiry" },
                      ...(matches?.matches ?? []).map((m) => ({
                        value: m.id,
                        label: `${m.fullName}${m.companyName ? ` (${m.companyName})` : ""}: same ${m.matchedOn.join(" and ")}`,
                      })),
                    ],
                  },
                  {
                    name: "allowDuplicate",
                    label: "If a matching profile exists",
                    type: "select",
                    options: [
                      { value: "false", label: "Stop and show it" },
                      { value: "true", label: "Create a separate profile anyway" },
                    ],
                  },
                ]}
              />
            </Card>
          ) : null}
          {canManage && enquiry.allowedStatuses.length > 0 ? (
            <Card title="Status">
              <ActionForm
                action={setEnquiryStatus}
                submitLabel="Change status"
                variant="secondary"
                fields={[
                  hidden("id", enquiry.id),
                  hidden("fromStatus", enquiry.status),
                  {
                    name: "status",
                    label: "New status",
                    type: "select",
                    required: true,
                    options: options(enquiry.allowedStatuses, "Choose"),
                  },
                  {
                    name: "reason",
                    label: "Reason",
                    type: "textarea",
                    maxLength: 500,
                    hint: "Required when marking the enquiry lost (5 to 500 characters).",
                  },
                ]}
              />
            </Card>
          ) : null}
          {canManage ? (
            <Card title="Triage">
              <ActionForm
                action={triageEnquiry}
                submitLabel="Save"
                variant="secondary"
                fields={[
                  hidden("id", enquiry.id),
                  hidden("version", String(enquiry.version)),
                  {
                    name: "priority",
                    label: "Priority",
                    type: "select",
                    options: options(PRIORITIES),
                    defaultValue: enquiry.priority,
                  },
                  {
                    name: "source",
                    label: "Source",
                    type: "select",
                    options: options(SOURCES),
                    defaultValue: enquiry.source,
                  },
                  {
                    name: "sourceDetail",
                    label: "Source detail",
                    maxLength: 200,
                    defaultValue: enquiry.sourceDetail ?? "",
                  },
                ]}
              />
            </Card>
          ) : null}
          {assignees ? (
            <Card title="Assignment">
              <ActionForm
                action={assignEnquiry}
                submitLabel="Assign"
                variant="secondary"
                fields={[
                  hidden("id", enquiry.id),
                  hidden("version", String(enquiry.version)),
                  {
                    name: "assigneeId",
                    label: "Assigned to",
                    type: "select",
                    defaultValue: enquiry.assignee?.id ?? "",
                    options: [
                      { value: "", label: "Unassigned" },
                      ...assignees.map((s) => ({ value: s.id, label: s.fullName })),
                    ],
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

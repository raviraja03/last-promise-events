import Link from "next/link";

import { addInteraction, mergeCustomer, updateCustomer } from "@/app/actions/crm";
import { ActivityPanel } from "@/components/crm/ActivityPanel";
import { RecordsPanel } from "@/components/crm/RecordsPanel";
import { ActionForm } from "@/components/forms/ActionForm";
import { hidden } from "@/components/forms/fields";
import {
  AccessDeniedState,
  Alert,
  Badge,
  ButtonLink,
  Card,
  EmptyState,
  ErrorState,
  PageHeader,
} from "@/components/ui";
import {
  type ActivityResponse,
  CUSTOMER_KINDS,
  type CustomerDetail,
  type Duplicates,
  formatDay,
  INTERACTION_KINDS,
  label,
  options,
  toneOf,
} from "@/lib/api/crm-types";
import { loadPage, staffApi } from "@/lib/api/staff-admin";
import { formatDateTime } from "@/lib/api/staff-types";
import { hasPermission, requirePermission } from "@/lib/auth/session";

import crm from "@/components/crm/crm.module.css";
import styles from "../../content.module.css";

export const metadata = { title: "Customer" };

export default async function CustomerPage({ params }: PageProps<"/customers/[id]">) {
  const { id } = await params;
  const path = `/customers/${id}`;
  const { session, allowed } = await requirePermission("customers.read", path);
  if (!allowed) return <AccessDeniedState permission="customers.read" />;

  const result = await loadPage<CustomerDetail>(`/admin/customers/${id}`, path);
  if (result.kind === "denied") return <AccessDeniedState permission="customers.read" />;
  if (result.kind === "error") return <ErrorState reference={result.failure.requestId} />;
  const customer = result.data;
  const active = customer.status === "ACTIVE";
  const canManage = hasPermission(session, "customers.manage") && active;

  const lookup = new URLSearchParams({
    ...(customer.email ? { email: customer.email } : {}),
    ...(customer.phone ? { phone: customer.phone } : {}),
    excludeId: customer.id,
  });
  const [activity, duplicates] = await Promise.all([
    staffApi<ActivityResponse>(`/admin/customers/${id}/activity`),
    active && (customer.email || customer.phone)
      ? staffApi<Duplicates>(`/admin/customers/duplicates?${lookup}`)
      : null,
  ]);
  const matches = duplicates?.ok ? duplicates.data : null;
  const version = String(customer.version);

  return (
    <>
      <PageHeader
        eyebrow="Customers"
        title={customer.fullName}
        description={customer.companyName ?? label(customer.kind)}
        actions={
          active && hasPermission(session, "leads.create") ? (
            <ButtonLink href={`/crm/leads?customerId=${customer.id}`}>New lead</ButtonLink>
          ) : undefined
        }
      />
      <div className={styles.columns}>
        <div className={styles.stack}>
          {!active ? (
            <Alert tone="warning">
              This profile was merged into another.{" "}
              {customer.mergedIntoId ? (
                <Link href={`/customers/${customer.mergedIntoId}`}>Open the kept profile</Link>
              ) : null}
            </Alert>
          ) : null}
          {matches && (matches.matches.length > 0 || matches.hiddenCount > 0) ? (
            <Alert tone="warning">
              Possible duplicates: {matches.matches.length} visible profile(s) share this e-mail or phone
              {matches.hiddenCount > 0 ? `, and ${matches.hiddenCount} outside your access` : ""}.
            </Alert>
          ) : null}
          <Card title="Profile">
            <dl className={styles.definition}>
              <dt>Type</dt>
              <dd>{label(customer.kind)}</dd>
              <dt>E-mail</dt>
              <dd>{customer.email ?? "—"}</dd>
              <dt>Phone</dt>
              <dd>{customer.phone ?? "—"}</dd>
              <dt>City</dt>
              <dd>{customer.city ?? "—"}</dd>
              <dt>Owner</dt>
              <dd>{customer.owner?.fullName ?? "—"}</dd>
              <dt>Created</dt>
              <dd>{formatDateTime(customer.createdAt)}</dd>
            </dl>
          </Card>
          <Card title="Leads">
            {customer.leads.length === 0 ? (
              <EmptyState title="No leads you can see" />
            ) : (
              <ul className={crm.list}>
                {customer.leads.map((lead) => (
                  <li key={lead.id}>
                    <Link href={`/crm/leads/${lead.id}`}>{lead.title}</Link>{" "}
                    <Badge tone={toneOf(lead.stage)}>{label(lead.stage)}</Badge>
                    <div className={styles.muted}>
                      {formatDay(lead.eventDate)} · {lead.assignee?.fullName ?? "Unassigned"}
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {customer.otherLeadCount > 0 ? (
              <p className={styles.muted}>
                {customer.otherLeadCount} more lead(s) are assigned to other staff.
              </p>
            ) : null}
          </Card>
          <Card title="Interaction history">
            {customer.interactions.length === 0 ? (
              <EmptyState title="No interactions logged" />
            ) : (
              <ol className={crm.timeline}>
                {customer.interactions.map((item) => (
                  <li key={item.id}>
                    <strong>
                      {label(item.kind)} ({label(item.direction).toLowerCase()})
                    </strong>{" "}
                    <span className={styles.muted}>
                      {formatDateTime(item.occurredAt)} · {item.staff?.fullName ?? "a former staff member"}
                    </span>
                    <div className={crm.preLine}>{item.summary}</div>
                  </li>
                ))}
              </ol>
            )}
            {canManage ? (
              <details className={styles.details}>
                <summary>Log an interaction</summary>
                <ActionForm
                  action={addInteraction}
                  submitLabel="Log"
                  fields={[
                    hidden("id", customer.id),
                    { name: "kind", label: "Kind", type: "select", options: options(INTERACTION_KINDS) },
                    {
                      name: "direction",
                      label: "Direction",
                      type: "select",
                      options: options(["OUTBOUND", "INBOUND"]),
                    },
                    { name: "occurredAt", label: "When", type: "datetime-local", required: true },
                    {
                      name: "leadId",
                      label: "About lead",
                      type: "select",
                      options: [
                        { value: "", label: "None" },
                        ...customer.leads.map((lead) => ({ value: lead.id, label: lead.title })),
                      ],
                    },
                    { name: "summary", label: "Summary", type: "textarea", required: true, maxLength: 2000 },
                  ]}
                />
              </details>
            ) : null}
          </Card>
          <RecordsPanel subjectType="customer" subjectId={customer.id} path={path} canWrite={canManage} />
          {activity.ok ? <ActivityPanel entries={activity.data.audit} /> : null}
        </div>
        <div className={styles.stack}>
          {canManage ? (
            <Card title="Edit profile">
              <ActionForm
                action={updateCustomer}
                submitLabel="Save"
                variant="secondary"
                fields={[
                  hidden("id", customer.id),
                  hidden("version", version),
                  {
                    name: "kind",
                    label: "Type",
                    type: "select",
                    options: options(CUSTOMER_KINDS),
                    defaultValue: customer.kind,
                  },
                  {
                    name: "fullName",
                    label: "Name",
                    required: true,
                    maxLength: 160,
                    defaultValue: customer.fullName,
                  },
                  {
                    name: "companyName",
                    label: "Company",
                    maxLength: 180,
                    defaultValue: customer.companyName ?? "",
                  },
                  {
                    name: "email",
                    label: "E-mail",
                    type: "email",
                    maxLength: 320,
                    defaultValue: customer.email ?? "",
                  },
                  { name: "phone", label: "Phone", maxLength: 20, defaultValue: customer.phone ?? "" },
                  { name: "city", label: "City", maxLength: 120, defaultValue: customer.city ?? "" },
                  {
                    name: "allowDuplicate",
                    label: "If another profile matches",
                    type: "select",
                    options: [
                      { value: "false", label: "Stop and show it" },
                      { value: "true", label: "Save anyway" },
                    ],
                  },
                ]}
              />
            </Card>
          ) : null}
          {canManage && matches && matches.matches.length > 0 ? (
            <Card
              title="Merge a duplicate into this profile"
              description="The duplicate's leads, interactions and notes move here; the duplicate is kept, marked merged."
            >
              <ul className={crm.list}>
                {matches.matches.map((match) => (
                  <li key={match.id}>
                    <Link href={`/customers/${match.id}`}>{match.fullName}</Link>
                    <div className={styles.muted}>
                      Same {match.matchedOn.join(" and ")} ·{" "}
                      {[match.email, match.phone].filter(Boolean).join(" · ")}
                    </div>
                  </li>
                ))}
              </ul>
              <ActionForm
                action={mergeCustomer}
                submitLabel="Merge"
                variant="danger"
                confirmMessage="Merge the chosen profile into this one? This cannot be undone from the admin panel."
                fields={[
                  hidden("id", customer.id),
                  hidden("version", version),
                  {
                    name: "duplicateId",
                    label: "Duplicate profile",
                    type: "select",
                    required: true,
                    options: [
                      { value: "", label: "Choose" },
                      ...matches.matches.map((m) => ({
                        value: m.id,
                        label: `${m.fullName} (${m.matchedOn.join(", ")})`,
                      })),
                    ],
                  },
                  { name: "reason", label: "Reason", type: "textarea", required: true, maxLength: 500 },
                ]}
              />
            </Card>
          ) : null}
        </div>
      </div>
    </>
  );
}

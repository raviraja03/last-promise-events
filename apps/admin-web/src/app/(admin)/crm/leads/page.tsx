import Link from "next/link";

import { createLead, moveLead } from "@/app/actions/crm";
import { ActionForm } from "@/components/forms/ActionForm";
import { hidden } from "@/components/forms/fields";
import { AccessDeniedState, Card, ErrorState, PageHeader } from "@/components/ui";
import { assigneesFor, oneOf, paramReader } from "@/lib/api/crm-form";
import {
  type Customer,
  CUSTOMER_KINDS,
  formatDay,
  label,
  type LeadBoard,
  nextStages,
  options,
  STAFF_SOURCES,
} from "@/lib/api/crm-types";
import { loadPage, staffApi } from "@/lib/api/staff-admin";
import { hasPermission, requirePermission } from "@/lib/auth/session";
import { formatPrice } from "@/lib/catalogue-format";

import crm from "@/components/crm/crm.module.css";
import styles from "../../content.module.css";

export const metadata = { title: "Leads" };

const PATH = "/crm/leads";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function LeadsPage({ searchParams }: PageProps<"/crm/leads">) {
  const { session, allowed } = await requirePermission("leads.read", PATH);
  if (!allowed) return <AccessDeniedState permission="leads.read" />;

  const text = paramReader(await searchParams);
  const q = text("q");
  const assignee = oneOf(text("assignee"), ["me", "unassigned"]);
  const customerId = UUID.test(text("customerId")) ? text("customerId") : "";
  const filters = { ...(q ? { q } : {}), ...(assignee ? { assignee } : {}) };

  const canCreate = hasPermission(session, "leads.create");
  const canMove = hasPermission(session, "leads.update");
  const [board, assignees, customer] = await Promise.all([
    loadPage<LeadBoard>(`/admin/leads/board?${new URLSearchParams(filters)}`, PATH),
    canCreate ? assigneesFor(session, "leads.assign") : null,
    canCreate && customerId ? staffApi<Customer>(`/admin/customers/${customerId}`) : null,
  ]);
  if (board.kind === "denied") return <AccessDeniedState permission="leads.read" />;
  if (board.kind === "error") return <ErrorState reference={board.failure.requestId} />;
  const forCustomer = customer?.ok ? customer.data : null;

  return (
    <>
      <PageHeader
        eyebrow="CRM"
        title="Lead pipeline"
        description={`Open leads by stage. Won and lost leads stay on the board for ${board.data.closedWithinDays} days.`}
      />
      <div className={styles.stack}>
        <Card>
          <form className={styles.filters} method="get">
            <label>
              Search
              <input name="q" defaultValue={q} placeholder="Title, customer, city" maxLength={100} />
            </label>
            <label>
              Assigned
              <select name="assignee" defaultValue={assignee}>
                <option value="">Anyone</option>
                <option value="me">Me</option>
                <option value="unassigned">Unassigned</option>
              </select>
            </label>
            <button type="submit">Filter</button>
          </form>
          <div className={crm.board}>
            {board.data.columns.map((column) => (
              <section key={column.stage} className={crm.column} aria-label={label(column.stage)}>
                <h3>
                  <span>{label(column.stage)}</span>
                  <span className={crm.muted}>{column.count}</span>
                </h3>
                {column.items.length === 0 ? <p className={crm.muted}>No leads</p> : null}
                {column.items.map((lead) => (
                  <article key={lead.id} className={crm.cardItem}>
                    <Link href={`/crm/leads/${lead.id}`}>{lead.title}</Link>
                    <span className={crm.muted}>
                      {lead.customer.fullName ?? "Customer"} · {lead.assignee?.fullName ?? "Unassigned"}
                    </span>
                    <span className={crm.muted}>
                      {formatDay(lead.eventDate)}
                      {lead.budgetMinor !== null ? ` · ${formatPrice(lead.budgetMinor)}` : ""}
                    </span>
                    {canMove && nextStages(lead.stage).length > 0 ? (
                      <details className={crm.inlineDetails}>
                        <summary>Move</summary>
                        <ActionForm
                          action={moveLead}
                          submitLabel="Move"
                          variant="secondary"
                          hideOnDone
                          fields={[
                            hidden("id", lead.id),
                            hidden("version", String(lead.version)),
                            {
                              name: "stage",
                              label: "To",
                              type: "select",
                              required: true,
                              options: options(nextStages(lead.stage)),
                            },
                            {
                              name: "reason",
                              label: "Reason",
                              maxLength: 500,
                              hint: "Required for lost.",
                            },
                          ]}
                        />
                      </details>
                    ) : null}
                  </article>
                ))}
                {column.count > column.items.length ? (
                  <p className={crm.muted}>and {column.count - column.items.length} more (use search)</p>
                ) : null}
              </section>
            ))}
          </div>
        </Card>
        {canCreate ? (
          <Card
            title={forCustomer ? `New lead for ${forCustomer.fullName}` : "Create a lead"}
            description="A lead you create is assigned to you unless you choose someone else."
          >
            <details className={styles.details} open={Boolean(forCustomer)}>
              <summary>New lead</summary>
              <ActionForm
                action={createLead}
                submitLabel="Create lead"
                layout="grid"
                fields={[
                  ...(forCustomer
                    ? [hidden("customerId", forCustomer.id)]
                    : [
                        {
                          name: "kind",
                          label: "Customer type",
                          type: "select" as const,
                          options: options(CUSTOMER_KINDS),
                        },
                        { name: "fullName", label: "Customer name", required: true, maxLength: 160 },
                        { name: "companyName", label: "Company", maxLength: 180 },
                        { name: "email", label: "E-mail", type: "email" as const, maxLength: 320 },
                        {
                          name: "phone",
                          label: "Phone",
                          maxLength: 20,
                          hint: "E-mail or phone is required.",
                        },
                        { name: "customerCity", label: "Customer city", maxLength: 120 },
                        {
                          name: "allowDuplicate",
                          label: "If a matching profile exists",
                          type: "select" as const,
                          options: [
                            { value: "false", label: "Stop and show it" },
                            { value: "true", label: "Create a separate profile anyway" },
                          ],
                        },
                      ]),
                  { name: "title", label: "Lead title", required: true, maxLength: 160 },
                  {
                    name: "source",
                    label: "Source",
                    type: "select",
                    options: options(STAFF_SOURCES, "Not given"),
                  },
                  { name: "eventType", label: "Event type", maxLength: 120 },
                  { name: "eventDate", label: "Event date", type: "date" },
                  { name: "city", label: "Event city", maxLength: 120 },
                  { name: "guestCount", label: "Guests", inputMode: "numeric" },
                  { name: "budget", label: "Budget (₹)", inputMode: "numeric" },
                  { name: "expectedCloseOn", label: "Expected close", type: "date" },
                  ...(assignees
                    ? [
                        {
                          name: "assigneeId",
                          label: "Assign to",
                          type: "select" as const,
                          options: [
                            { value: "", label: "Me" },
                            ...assignees.map((s) => ({ value: s.id, label: s.fullName })),
                          ],
                        },
                      ]
                    : []),
                ]}
              />
            </details>
          </Card>
        ) : null}
      </div>
    </>
  );
}

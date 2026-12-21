import Link from "next/link";

import { createEnquiry } from "@/app/actions/enquiries";
import { ActionForm } from "@/components/forms/ActionForm";
import { AccessDeniedState, Badge, Card, EmptyState, ErrorState, PageHeader } from "@/components/ui";
import { assigneesFor, oneOf, paramReader } from "@/lib/api/crm-form";
import {
  BUDGET_BANDS,
  CONTACT_METHODS,
  ENQUIRY_STATUSES,
  type EnquiryDashboard,
  type EnquirySummary,
  formatDay,
  label,
  options,
  PRIORITIES,
  SERVICE_CATEGORIES,
  SOURCES,
  STAFF_SOURCES,
  toneOf,
  VENUE_STATUSES,
} from "@/lib/api/crm-types";
import { loadPage, staffApi } from "@/lib/api/staff-admin";
import { formatDateTime, type PageMeta } from "@/lib/api/staff-types";
import { hasPermission, requirePermission } from "@/lib/auth/session";

import crm from "@/components/crm/crm.module.css";
import styles from "../content.module.css";

export const metadata = { title: "Enquiries" };

const PATH = "/enquiries";
const OPEN = ["NEW", "CONTACTED", "QUALIFIED", "PROPOSAL_SENT", "NEGOTIATION"];

export default async function EnquiriesPage({ searchParams }: PageProps<"/enquiries">) {
  const { session, allowed } = await requirePermission("enquiries.read", PATH);
  if (!allowed) return <AccessDeniedState permission="enquiries.read" />;

  const text = paramReader(await searchParams);
  const q = text("q");
  const status = oneOf(text("status"), ENQUIRY_STATUSES);
  const priority = oneOf(text("priority"), PRIORITIES);
  const source = oneOf(text("source"), SOURCES);
  const assignee = oneOf(text("assignee"), ["me", "unassigned"]);
  const page = Math.max(1, Number.parseInt(text("page") || "1", 10) || 1);
  const filters = {
    ...(q ? { q } : {}),
    ...(status ? { status } : {}),
    ...(priority ? { priority } : {}),
    ...(source ? { source } : {}),
    ...(assignee ? { assignee } : {}),
  };

  const [list, dashboard, assignees] = await Promise.all([
    loadPage<EnquirySummary[]>(
      `/admin/enquiries?${new URLSearchParams({ ...filters, page: String(page), pageSize: "25" })}`,
      PATH,
    ),
    staffApi<EnquiryDashboard>("/admin/enquiries/dashboard"),
    assigneesFor(session, "enquiries.assign"),
  ]);
  if (list.kind === "denied") return <AccessDeniedState permission="enquiries.read" />;
  if (list.kind === "error") return <ErrorState reference={list.failure.requestId} />;
  const meta = list.meta as PageMeta | undefined;
  const pageLink = (target: number) => `${PATH}?${new URLSearchParams({ ...filters, page: String(target) })}`;
  const canCreate = hasPermission(session, "enquiries.manage");
  const stats = dashboard.ok ? dashboard.data : null;

  return (
    <>
      <PageHeader
        eyebrow="Enquiries"
        title="Enquiries"
        description="Website enquiries and the ones staff record from calls, e-mails and walk-ins. Qualified enquiries become leads in the CRM."
      />
      <div className={styles.stack}>
        {stats ? (
          <Card title="Overview" description="Counts within the enquiries you can see.">
            <dl className={crm.stats}>
              <div>
                <dt>Open</dt>
                <dd>{OPEN.reduce((sum, key) => sum + (stats.byStatus[key] ?? 0), 0)}</dd>
              </div>
              <div>
                <dt>New this week</dt>
                <dd>{stats.newThisWeek}</dd>
              </div>
              <div>
                <dt>Unassigned (open)</dt>
                <dd>{stats.unassignedOpen}</dd>
              </div>
              <div>
                <dt>Urgent (open)</dt>
                <dd>{stats.urgentOpen}</dd>
              </div>
              <div>
                <dt>Follow-ups open</dt>
                <dd>{stats.followUps.open}</dd>
              </div>
              <div>
                <dt>Follow-ups overdue</dt>
                <dd>{stats.followUps.overdue}</dd>
              </div>
            </dl>
            <p className={crm.muted}>
              By status:{" "}
              {ENQUIRY_STATUSES.map((key) => `${label(key)} ${stats.byStatus[key] ?? 0}`).join(" · ")}
            </p>
          </Card>
        ) : null}
        <Card title="Enquiries">
          <form className={styles.filters} method="get">
            <label>
              Search
              <input name="q" defaultValue={q} placeholder="Name, e-mail, phone, reference" maxLength={100} />
            </label>
            <label>
              Status
              <select name="status" defaultValue={status}>
                {options(ENQUIRY_STATUSES, "Any").map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Priority
              <select name="priority" defaultValue={priority}>
                {options(PRIORITIES, "Any").map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Source
              <select name="source" defaultValue={source}>
                {options(SOURCES, "Any").map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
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
          {list.data.length === 0 ? (
            <EmptyState
              title="No enquiries"
              description={Object.keys(filters).length ? "No enquiry matches these filters." : undefined}
            />
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">Enquiry</th>
                    <th scope="col">Status</th>
                    <th scope="col">Priority</th>
                    <th scope="col">Event</th>
                    <th scope="col">Assigned</th>
                    <th scope="col">Received</th>
                  </tr>
                </thead>
                <tbody>
                  {list.data.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <Link href={`/enquiries/${item.id}`}>{item.customerName}</Link>
                        <div className={styles.muted}>
                          {item.reference} · {label(item.source)}
                        </div>
                      </td>
                      <td>
                        <Badge tone={toneOf(item.status)}>{label(item.status)}</Badge>
                        {item.leadId ? <div className={styles.muted}>Converted</div> : null}
                      </td>
                      <td>
                        <Badge tone={toneOf(item.priority)}>{label(item.priority)}</Badge>
                      </td>
                      <td>
                        {item.eventType}
                        <div className={styles.muted}>
                          {item.eventCity} · {formatDay(item.eventDate)}
                        </div>
                      </td>
                      <td>{item.assignee?.fullName ?? <span className={styles.muted}>Unassigned</span>}</td>
                      <td className={styles.muted}>{formatDateTime(item.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {meta && meta.totalPages > 1 ? (
            <nav className={styles.pager} aria-label="Pages">
              {page > 1 ? <Link href={pageLink(page - 1)}>Previous</Link> : null}
              <span>
                Page {meta.page} of {meta.totalPages} ({meta.totalItems} enquiries)
              </span>
              {page < meta.totalPages ? <Link href={pageLink(page + 1)}>Next</Link> : null}
            </nav>
          ) : null}
        </Card>
        {canCreate ? (
          <Card
            title="Record an enquiry"
            description="For enquiries that arrive by phone, e-mail, WhatsApp or in person. Website enquiries arrive on their own."
          >
            <details className={styles.details}>
              <summary>New enquiry</summary>
              <ActionForm
                action={createEnquiry}
                submitLabel="Record enquiry"
                layout="grid"
                fields={[
                  { name: "customerName", label: "Customer name", required: true, maxLength: 160 },
                  { name: "customerEmail", label: "E-mail", type: "email", required: true, maxLength: 320 },
                  { name: "customerPhone", label: "Phone", required: true, maxLength: 20 },
                  {
                    name: "preferredContactMethod",
                    label: "Preferred contact",
                    type: "select",
                    options: options(CONTACT_METHODS),
                    defaultValue: "phone",
                  },
                  { name: "companyName", label: "Company", maxLength: 180 },
                  {
                    name: "serviceCategory",
                    label: "Service",
                    type: "select",
                    required: true,
                    options: options(SERVICE_CATEGORIES, "Choose a service"),
                  },
                  { name: "eventType", label: "Event type", required: true, maxLength: 120 },
                  { name: "eventDate", label: "Event date", type: "date" },
                  {
                    name: "dateFlexible",
                    label: "Date flexible",
                    type: "select",
                    options: [
                      { value: "false", label: "No" },
                      { value: "true", label: "Yes" },
                    ],
                  },
                  { name: "eventCity", label: "City", required: true, maxLength: 120 },
                  { name: "eventLocation", label: "Location", maxLength: 180 },
                  { name: "expectedGuests", label: "Guests", inputMode: "numeric" },
                  {
                    name: "estimatedBudget",
                    label: "Budget",
                    type: "select",
                    options: options(BUDGET_BANDS, "Not given"),
                  },
                  {
                    name: "venueStatus",
                    label: "Venue",
                    type: "select",
                    options: options(VENUE_STATUSES),
                    defaultValue: "undecided",
                  },
                  {
                    name: "source",
                    label: "Source",
                    type: "select",
                    required: true,
                    options: options(STAFF_SOURCES, "Choose a source"),
                  },
                  {
                    name: "sourceDetail",
                    label: "Source detail",
                    maxLength: 200,
                    hint: "E.g. who referred them.",
                  },
                  {
                    name: "priority",
                    label: "Priority",
                    type: "select",
                    options: options(PRIORITIES),
                    defaultValue: "MEDIUM",
                  },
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
                  { name: "eventDescription", label: "Details", type: "textarea", maxLength: 5000 },
                  {
                    name: "consentToContact",
                    label: "Consent to contact",
                    type: "select",
                    required: true,
                    options: [
                      { value: "", label: "Choose" },
                      { value: "true", label: "The customer agreed to be contacted" },
                    ],
                  },
                ]}
              />
            </details>
          </Card>
        ) : null}
      </div>
    </>
  );
}

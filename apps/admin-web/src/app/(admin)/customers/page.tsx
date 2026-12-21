import Link from "next/link";

import { createCustomer } from "@/app/actions/crm";
import { ActionForm } from "@/components/forms/ActionForm";
import { AccessDeniedState, Badge, Card, EmptyState, ErrorState, PageHeader } from "@/components/ui";
import { oneOf, paramReader } from "@/lib/api/crm-form";
import { type Customer, CUSTOMER_KINDS, label, options } from "@/lib/api/crm-types";
import { loadPage } from "@/lib/api/staff-admin";
import { formatDateTime, type PageMeta } from "@/lib/api/staff-types";
import { hasPermission, requirePermission } from "@/lib/auth/session";

import styles from "../content.module.css";

export const metadata = { title: "Customers" };

const PATH = "/customers";

export default async function CustomersPage({ searchParams }: PageProps<"/customers">) {
  const { session, allowed } = await requirePermission("customers.read", PATH);
  if (!allowed) return <AccessDeniedState permission="customers.read" />;

  const text = paramReader(await searchParams);
  const q = text("q");
  const status = oneOf(text("status"), ["ACTIVE", "MERGED"]) || "ACTIVE";
  const page = Math.max(1, Number.parseInt(text("page") || "1", 10) || 1);
  const filters = { ...(q ? { q } : {}), status };
  const list = await loadPage<Customer[]>(
    `/admin/customers?${new URLSearchParams({ ...filters, page: String(page), pageSize: "25" })}`,
    PATH,
  );
  if (list.kind === "denied") return <AccessDeniedState permission="customers.read" />;
  if (list.kind === "error") return <ErrorState reference={list.failure.requestId} />;
  const meta = list.meta as PageMeta | undefined;
  const pageLink = (target: number) => `${PATH}?${new URLSearchParams({ ...filters, page: String(target) })}`;

  return (
    <>
      <PageHeader
        eyebrow="Customers"
        title="Customer profiles"
        description="People and companies the sales team works with. Profiles sharing an e-mail or phone are flagged as possible duplicates."
      />
      <div className={styles.columns}>
        <Card title="Customers">
          <form className={styles.filters} method="get">
            <label>
              Search
              <input
                name="q"
                defaultValue={q}
                placeholder="Name, company, e-mail, phone, city"
                maxLength={100}
              />
            </label>
            <label>
              Show
              <select name="status" defaultValue={status}>
                <option value="ACTIVE">Active</option>
                <option value="MERGED">Merged away</option>
              </select>
            </label>
            <button type="submit">Filter</button>
          </form>
          {list.data.length === 0 ? (
            <EmptyState
              title="No customers"
              description={q ? "No profile matches this search." : undefined}
            />
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">Customer</th>
                    <th scope="col">Contact</th>
                    <th scope="col">City</th>
                    <th scope="col">Owner</th>
                    <th scope="col">Updated</th>
                  </tr>
                </thead>
                <tbody>
                  {list.data.map((customer) => (
                    <tr key={customer.id}>
                      <td>
                        <Link href={`/customers/${customer.id}`}>{customer.fullName}</Link>
                        <div className={styles.muted}>
                          {customer.companyName ?? label(customer.kind)}
                          {customer.status === "MERGED" ? (
                            <>
                              {" "}
                              <Badge>Merged</Badge>
                            </>
                          ) : null}
                        </div>
                      </td>
                      <td>
                        {customer.email ?? "—"}
                        <div className={styles.muted}>{customer.phone ?? ""}</div>
                      </td>
                      <td>{customer.city ?? "—"}</td>
                      <td>{customer.owner?.fullName ?? "—"}</td>
                      <td className={styles.muted}>{formatDateTime(customer.updatedAt)}</td>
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
                Page {meta.page} of {meta.totalPages} ({meta.totalItems} customers)
              </span>
              {page < meta.totalPages ? <Link href={pageLink(page + 1)}>Next</Link> : null}
            </nav>
          ) : null}
        </Card>
        {hasPermission(session, "customers.manage") ? (
          <Card
            title="Add a customer"
            description="An e-mail or a phone number is required. Indian mobile numbers may be entered without +91."
          >
            <ActionForm
              action={createCustomer}
              submitLabel="Create profile"
              fields={[
                { name: "kind", label: "Type", type: "select", options: options(CUSTOMER_KINDS) },
                { name: "fullName", label: "Name", required: true, maxLength: 160 },
                { name: "companyName", label: "Company", maxLength: 180, hint: "Required for a company." },
                { name: "email", label: "E-mail", type: "email", maxLength: 320 },
                { name: "phone", label: "Phone", maxLength: 20 },
                { name: "city", label: "City", maxLength: 120 },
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
      </div>
    </>
  );
}

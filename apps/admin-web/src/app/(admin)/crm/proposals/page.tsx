import Link from "next/link";

import { AccessDeniedState, Badge, Card, EmptyState, ErrorState, PageHeader } from "@/components/ui";
import { oneOf, paramReader } from "@/lib/api/crm-form";
import {
  formatDay,
  label,
  options,
  PROPOSAL_STATUSES,
  type ProposalSummary,
  toneOf,
} from "@/lib/api/crm-types";
import { loadPage } from "@/lib/api/staff-admin";
import { formatDateTime, type PageMeta } from "@/lib/api/staff-types";
import { requirePermission } from "@/lib/auth/session";
import { formatPrice } from "@/lib/catalogue-format";

import styles from "../../content.module.css";

export const metadata = { title: "Proposals" };

const PATH = "/crm/proposals";

export default async function ProposalsPage({ searchParams }: PageProps<"/crm/proposals">) {
  const { allowed } = await requirePermission("proposals.read", PATH);
  if (!allowed) return <AccessDeniedState permission="proposals.read" />;

  const text = paramReader(await searchParams);
  const q = text("q");
  const status = oneOf(text("status"), PROPOSAL_STATUSES);
  const page = Math.max(1, Number.parseInt(text("page") || "1", 10) || 1);
  const filters = { ...(q ? { q } : {}), ...(status ? { status } : {}) };
  const list = await loadPage<ProposalSummary[]>(
    `/admin/proposals?${new URLSearchParams({ ...filters, page: String(page), pageSize: "25" })}`,
    PATH,
  );
  if (list.kind === "denied") return <AccessDeniedState permission="proposals.read" />;
  if (list.kind === "error") return <ErrorState reference={list.failure.requestId} />;
  const meta = list.meta as PageMeta | undefined;
  const pageLink = (target: number) => `${PATH}?${new URLSearchParams({ ...filters, page: String(target) })}`;

  return (
    <>
      <PageHeader
        eyebrow="CRM"
        title="Proposals"
        description="Quotes prepared for leads. Draft one from a lead's page. Staff record when a proposal is sent and the customer's answer; no payment is taken here."
      />
      <Card>
        <form className={styles.filters} method="get">
          <label>
            Search
            <input name="q" defaultValue={q} placeholder="Title, lead, customer" maxLength={100} />
          </label>
          <label>
            Status
            <select name="status" defaultValue={status}>
              {options(PROPOSAL_STATUSES, "Any").map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <button type="submit">Filter</button>
        </form>
        {list.data.length === 0 ? (
          <EmptyState title="No proposals" description="Draft a proposal from a lead's page." />
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Proposal</th>
                  <th scope="col">Status</th>
                  <th scope="col">Total</th>
                  <th scope="col">Valid until</th>
                  <th scope="col">Updated</th>
                </tr>
              </thead>
              <tbody>
                {list.data.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <Link href={`/crm/proposals/${item.id}`}>
                        #{item.number} {item.title}
                      </Link>
                      <div className={styles.muted}>
                        {item.customer.fullName} · {item.lead.title}
                      </div>
                    </td>
                    <td>
                      <Badge tone={toneOf(item.status)}>{label(item.status)}</Badge>
                      <div className={styles.muted}>Revision {item.revision}</div>
                    </td>
                    <td>{formatPrice(item.totalMinor)}</td>
                    <td>{formatDay(item.validUntil)}</td>
                    <td className={styles.muted}>{formatDateTime(item.updatedAt)}</td>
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
              Page {meta.page} of {meta.totalPages} ({meta.totalItems} proposals)
            </span>
            {page < meta.totalPages ? <Link href={pageLink(page + 1)}>Next</Link> : null}
          </nav>
        ) : null}
      </Card>
    </>
  );
}

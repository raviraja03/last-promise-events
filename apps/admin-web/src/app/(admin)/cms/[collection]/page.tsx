import Link from "next/link";
import { notFound } from "next/navigation";

import { saveCmsItem } from "@/app/actions/cms";
import { ActionForm } from "@/components/forms/ActionForm";
import { hidden } from "@/components/forms/fields";
import { AccessDeniedState, Badge, Card, EmptyState, ErrorState, PageHeader } from "@/components/ui";
import { type CmsItem, type Media, STATUS_BADGE, statusLabel } from "@/lib/api/catalogue-types";
import { loadPage, staffApi } from "@/lib/api/staff-admin";
import { formatDateTime, type PageMeta } from "@/lib/api/staff-types";
import { hasPermission, requirePermission } from "@/lib/auth/session";
import { CMS_META, cmsFields, isCmsCollection, PAGE_KINDS } from "@/lib/cms-collections";

import styles from "../../content.module.css";

const STATUSES = ["DRAFT", "PUBLISHED", "UNPUBLISHED", "ARCHIVED"] as const;

export async function generateMetadata({ params }: PageProps<"/cms/[collection]">) {
  const { collection } = await params;
  return { title: isCmsCollection(collection) ? CMS_META[collection].title : "Not found" };
}

export default async function CmsListPage({ params, searchParams }: PageProps<"/cms/[collection]">) {
  const { collection } = await params;
  if (!isCmsCollection(collection)) notFound();
  const meta = CMS_META[collection];
  const path = `/cms/${collection}`;
  const { session, allowed } = await requirePermission("cms.read", path);
  if (!allowed) return <AccessDeniedState permission="cms.read" />;

  const query = await searchParams;
  const text = (name: string) =>
    typeof query[name] === "string" ? (query[name] as string).slice(0, 100) : "";
  const q = text("q");
  const status = (STATUSES as readonly string[]).includes(text("status")) ? text("status") : "";
  const kind =
    collection === "pages" && (PAGE_KINDS as readonly string[]).includes(text("kind")) ? text("kind") : "";
  const page = Math.max(1, Number.parseInt(text("page") || "1", 10) || 1);
  const filters = { ...(q ? { q } : {}), ...(status ? { status } : {}), ...(kind ? { kind } : {}) };

  const list = await loadPage<CmsItem[]>(
    `/admin/cms/${collection}?${new URLSearchParams({ ...filters, page: String(page), pageSize: "25" })}`,
    path,
  );
  if (list.kind === "denied") return <AccessDeniedState permission="cms.read" />;
  if (list.kind === "error") return <ErrorState reference={list.failure.requestId} />;
  const pageMeta = list.meta as PageMeta | undefined;
  const pageLink = (target: number) => `${path}?${new URLSearchParams({ ...filters, page: String(target) })}`;

  const canManage = hasPermission(session, "cms.manage");
  const media =
    canManage && collection !== "faqs" ? await staffApi<Media[]>("/admin/media?pageSize=100") : null;
  const mediaOptions = media?.ok ? media.data.map((m) => ({ value: m.id, label: m.originalName })) : [];

  return (
    <>
      <PageHeader eyebrow="CMS" title={meta.title} description={meta.description} />
      <div className={styles.columns}>
        <Card title={meta.title}>
          <form className={styles.filters} method="get">
            <label>
              Search
              <input name="q" defaultValue={q} maxLength={100} />
            </label>
            <label>
              Status
              <select name="status" defaultValue={status}>
                <option value="">Any</option>
                {STATUSES.map((value) => (
                  <option key={value} value={value}>
                    {statusLabel(value)}
                  </option>
                ))}
              </select>
            </label>
            {collection === "pages" ? (
              <label>
                Type
                <select name="kind" defaultValue={kind}>
                  <option value="">Any</option>
                  {PAGE_KINDS.map((value) => (
                    <option key={value} value={value}>
                      {value.replace("_", " ").toLowerCase()}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <button type="submit">Filter</button>
          </form>
          {list.data.length === 0 ? (
            <EmptyState
              title={`No ${meta.singular}s`}
              description={
                Object.keys(filters).length
                  ? "Nothing matches these filters."
                  : `Create the first ${meta.singular}.`
              }
            />
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">Title</th>
                    <th scope="col">Status</th>
                    <th scope="col">Updated</th>
                  </tr>
                </thead>
                <tbody>
                  {list.data.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <Link href={`${path}/${item.id}`}>{meta.label(item)}</Link>
                        {collection === "pages" ? (
                          <div className={styles.muted}>
                            {String(item.kind).replace("_", " ").toLowerCase()} · /{String(item.slug)}
                          </div>
                        ) : null}
                        {collection === "banners" ? (
                          <div className={styles.muted}>
                            {String(item.placement).replace("_", " ").toLowerCase()}
                          </div>
                        ) : null}
                        {collection === "faqs" && item.topic ? (
                          <div className={styles.muted}>{String(item.topic)}</div>
                        ) : null}
                      </td>
                      <td>
                        <Badge tone={STATUS_BADGE[item.status]}>{statusLabel(item.status)}</Badge>
                      </td>
                      <td className={styles.muted}>{formatDateTime(item.updatedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {pageMeta && pageMeta.totalPages > 1 ? (
            <nav className={styles.pager} aria-label="Pages">
              {page > 1 ? <Link href={pageLink(page - 1)}>Previous</Link> : null}
              <span>
                Page {pageMeta.page} of {pageMeta.totalPages} ({pageMeta.totalItems})
              </span>
              {page < pageMeta.totalPages ? <Link href={pageLink(page + 1)}>Next</Link> : null}
            </nav>
          ) : null}
        </Card>
        {canManage ? (
          <Card title={`New ${meta.singular}`} description="Saved as a draft; publishing is a separate step.">
            <ActionForm
              action={saveCmsItem}
              submitLabel="Create draft"
              fields={[hidden("collection", collection), ...cmsFields(collection, undefined, mediaOptions)]}
            />
          </Card>
        ) : null}
      </div>
    </>
  );
}

import Link from "next/link";

import { saveAltText, uploadMedia } from "@/app/actions/catalogue";
import { ActionForm } from "@/components/forms/ActionForm";
import { hidden } from "@/components/forms/fields";
import { AccessDeniedState, Card, EmptyState, ErrorState, PageHeader } from "@/components/ui";
import { type Media, previewUrl } from "@/lib/api/catalogue-types";
import { loadPage } from "@/lib/api/staff-admin";
import type { PageMeta } from "@/lib/api/staff-types";
import { hasPermission, requirePermission } from "@/lib/auth/session";
import { formatBytes } from "@/lib/catalogue-format";

import styles from "../content.module.css";

export const metadata = { title: "Media library" };

const PATH = "/media";

export default async function MediaPage({ searchParams }: PageProps<"/media">) {
  const { session, allowed } = await requirePermission("media.upload", PATH);
  if (!allowed) return <AccessDeniedState permission="media.upload" />;

  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.slice(0, 100) : "";
  const page = Math.max(1, Number.parseInt(typeof params.page === "string" ? params.page : "1", 10) || 1);
  const query = new URLSearchParams({ page: String(page), pageSize: "24", ...(q ? { q } : {}) });
  const list = await loadPage<Media[]>(`/admin/media?${query}`, PATH);
  if (list.kind === "denied") return <AccessDeniedState permission="media.upload" />;
  if (list.kind === "error") return <ErrorState reference={list.failure.requestId} />;
  const meta = list.meta as PageMeta | undefined;
  const canUpload = hasPermission(session, "media.upload");
  const pageLink = (target: number) =>
    `${PATH}?${new URLSearchParams({ ...(q ? { q } : {}), page: String(target) })}`;

  return (
    <>
      <PageHeader
        eyebrow="Catalogue"
        title="Media library"
        description="Images for event covers, galleries, banners and pages. JPEG, PNG or WebP; the type is checked from the file itself."
      />
      <div className={styles.columns}>
        <Card title="Images">
          <form className={styles.filters} method="get">
            <label>
              Search
              <input name="q" defaultValue={q} placeholder="File name" maxLength={100} />
            </label>
            <button type="submit">Filter</button>
          </form>
          {list.data.length === 0 ? (
            <EmptyState
              title="No images"
              description={q ? "No file name matches." : "Upload the first image."}
            />
          ) : (
            <div className={styles.thumbs}>
              {list.data.map((item) => (
                <figure key={item.id} className={styles.thumb}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- served by admin-web's own route */}
                  <img src={previewUrl(item.id)} alt={item.altText ?? ""} loading="lazy" />
                  <figcaption>
                    <strong>{item.originalName}</strong>
                    <div className={styles.muted}>
                      {item.width}×{item.height} · {formatBytes(item.byteSize)}
                    </div>
                    <div className={styles.muted}>
                      {item.altText ? `Alt: ${item.altText}` : "No alt text yet"}
                    </div>
                  </figcaption>
                  {canUpload ? (
                    <details className={styles.details}>
                      <summary>Edit alt text</summary>
                      <ActionForm
                        action={saveAltText}
                        submitLabel="Save"
                        fields={[
                          hidden("id", item.id),
                          {
                            name: "altText",
                            label: "Alt text",
                            maxLength: 300,
                            defaultValue: item.altText ?? "",
                            hint: "Describe the image for people using screen readers.",
                          },
                        ]}
                      />
                    </details>
                  ) : null}
                </figure>
              ))}
            </div>
          )}
          {meta && meta.totalPages > 1 ? (
            <nav className={styles.pager} aria-label="Pages">
              {page > 1 ? <Link href={pageLink(page - 1)}>Previous</Link> : null}
              <span>
                Page {meta.page} of {meta.totalPages} ({meta.totalItems} images)
              </span>
              {page < meta.totalPages ? <Link href={pageLink(page + 1)}>Next</Link> : null}
            </nav>
          ) : null}
        </Card>
        {canUpload ? (
          <Card
            title="Upload an image"
            description="Up to 5 MB and 12,000 pixels a side. SVG and GIF are not accepted."
          >
            <ActionForm
              action={uploadMedia}
              submitLabel="Upload"
              pendingLabel="Uploading…"
              fields={[
                {
                  name: "file",
                  label: "Image",
                  type: "file",
                  required: true,
                  accept: "image/jpeg,image/png,image/webp",
                },
                {
                  name: "altText",
                  label: "Alt text",
                  maxLength: 300,
                  hint: "A short description of the image, for accessibility.",
                },
              ]}
            />
          </Card>
        ) : null}
      </div>
    </>
  );
}

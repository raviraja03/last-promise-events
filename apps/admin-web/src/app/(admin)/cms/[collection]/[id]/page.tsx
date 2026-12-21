import { notFound } from "next/navigation";

import { saveCmsItem, transitionCmsItem } from "@/app/actions/cms";
import { ActionForm } from "@/components/forms/ActionForm";
import { hidden } from "@/components/forms/fields";
import { AccessDeniedState, Alert, Badge, Card, ErrorState, PageHeader } from "@/components/ui";
import {
  type AuditRow,
  type CmsItem,
  type CmsStatus,
  type Media,
  previewUrl,
  STATUS_BADGE,
  statusLabel,
} from "@/lib/api/catalogue-types";
import { loadPage, staffApi } from "@/lib/api/staff-admin";
import { formatDateTime } from "@/lib/api/staff-types";
import { hasPermission, requirePermission } from "@/lib/auth/session";
import { CMS_META, cmsFields, isCmsCollection } from "@/lib/cms-collections";

import styles from "../../../content.module.css";

export const metadata = { title: "Content" };

type Transition = {
  action: string;
  label: string;
  permission: string;
  reason: boolean;
  variant: "primary" | "danger";
  confirm?: string;
};

/** The CMS lifecycle apps/api enforces; shown here only to offer the right buttons. */
const TRANSITIONS: Record<CmsStatus, Transition[]> = {
  DRAFT: [
    {
      action: "publish",
      label: "Publish",
      permission: "cms.publish",
      reason: false,
      variant: "primary",
      confirm: "Publish this on the website now?",
    },
    {
      action: "archive",
      label: "Archive",
      permission: "cms.manage",
      reason: true,
      variant: "danger",
      confirm: "Archive this? Archived content cannot be reopened.",
    },
  ],
  PUBLISHED: [
    {
      action: "unpublish",
      label: "Unpublish",
      permission: "cms.publish",
      reason: true,
      variant: "danger",
      confirm: "Take this off the website?",
    },
  ],
  UNPUBLISHED: [
    {
      action: "publish",
      label: "Publish again",
      permission: "cms.publish",
      reason: false,
      variant: "primary",
    },
    {
      action: "archive",
      label: "Archive",
      permission: "cms.manage",
      reason: true,
      variant: "danger",
      confirm: "Archive this? Archived content cannot be reopened.",
    },
  ],
  ARCHIVED: [],
};

export default async function CmsItemPage({ params }: PageProps<"/cms/[collection]/[id]">) {
  const { collection, id } = await params;
  if (!isCmsCollection(collection)) notFound();
  const meta = CMS_META[collection];
  const path = `/cms/${collection}/${id}`;
  const { session, allowed } = await requirePermission("cms.read", path);
  if (!allowed) return <AccessDeniedState permission="cms.read" />;
  const loaded = await loadPage<CmsItem>(`/admin/cms/${collection}/${id}`, path);
  if (loaded.kind === "denied") return <AccessDeniedState permission="cms.read" />;
  if (loaded.kind === "error") return <ErrorState reference={loaded.failure.requestId} />;
  const item = loaded.data;
  const can = (permission: string) => hasPermission(session, permission);

  const isLive = item.status === "PUBLISHED";
  const canEdit = can("cms.manage") && item.status !== "ARCHIVED" && (!isLive || can("cms.publish"));
  const [history, media] = await Promise.all([
    staffApi<AuditRow[]>(`/admin/cms/${collection}/${id}/history`),
    canEdit && collection !== "faqs" ? staffApi<Media[]>("/admin/media?pageSize=100") : null,
  ]);
  const mediaOptions = media?.ok ? media.data.map((m) => ({ value: m.id, label: m.originalName })) : [];
  const transitions = TRANSITIONS[item.status].filter((t) => can(t.permission));
  const image = (item.cover ?? item.media) as Media | null | undefined;
  const readiness = Object.values(item.readiness ?? {});

  return (
    <>
      <PageHeader
        eyebrow={`CMS · ${meta.title}`}
        title={meta.label(item)}
        actions={<Badge tone={STATUS_BADGE[item.status]}>{statusLabel(item.status)}</Badge>}
      />
      <div className={styles.wide}>
        <Card title="Publishing">
          {readiness.length > 0 && item.status !== "ARCHIVED" ? (
            <Alert tone="warning">
              Before it can be published:
              <ul className={styles.checklist}>
                {readiness.map((problem) => (
                  <li key={problem}>{problem}</li>
                ))}
              </ul>
            </Alert>
          ) : null}
          <dl className={styles.definition}>
            {collection === "pages" ? (
              <>
                <dt>Type</dt>
                <dd>{String(item.kind).replace("_", " ").toLowerCase()}</dd>
                <dt>Website address</dt>
                <dd className={styles.mono}>/{String(item.slug)}</dd>
              </>
            ) : null}
            <dt>Published</dt>
            <dd>{formatDateTime(item.publishedAt)}</dd>
            <dt>Last changed</dt>
            <dd>
              {formatDateTime(item.updatedAt)} (version {item.version})
            </dd>
          </dl>
          {isLive && can("cms.manage") && !can("cms.publish") ? (
            <Alert tone="info">This is live. Editing it needs the publish permission (cms.publish).</Alert>
          ) : null}
          <div className={styles.actionsRow}>
            {transitions.map((t) => (
              <ActionForm
                key={t.action}
                action={transitionCmsItem}
                submitLabel={t.label}
                variant={t.variant}
                confirmMessage={t.confirm}
                fields={[
                  hidden("collection", collection),
                  hidden("id", item.id),
                  hidden("version", String(item.version)),
                  hidden("action", t.action),
                  ...(t.reason
                    ? [
                        {
                          name: "reason",
                          label: `Reason to ${t.label.toLowerCase()}`,
                          type: "textarea" as const,
                          required: true,
                          hint: "Recorded in the audit log.",
                        },
                      ]
                    : []),
                ]}
              />
            ))}
          </div>
        </Card>

        <Card title="Content">
          {image ? (
            // eslint-disable-next-line @next/next/no-img-element -- served by admin-web's own route
            <img className={styles.cover} src={previewUrl(image.id)} alt={image.altText ?? ""} />
          ) : null}
          {canEdit ? (
            <ActionForm
              action={saveCmsItem}
              layout="grid"
              submitLabel={isLive ? "Save live changes" : "Save"}
              confirmMessage={isLive ? "This is live. Save the changes to the website now?" : undefined}
              fields={[
                hidden("collection", collection),
                hidden("id", item.id),
                hidden("version", String(item.version)),
                ...cmsFields(collection, item, mediaOptions),
              ]}
            />
          ) : (
            <dl className={styles.definition}>
              {cmsFields(collection, item, []).map((field) => (
                <div key={field.name} className={styles.contents}>
                  <dt>{field.label}</dt>
                  <dd className={field.type === "textarea" ? styles.pre : undefined}>
                    {field.defaultValue || "—"}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </Card>

        <Card title="History" description="Every recorded change, newest first.">
          {!history.ok ? (
            <ErrorState reference={history.requestId} />
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">When</th>
                    <th scope="col">Action</th>
                    <th scope="col">Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {history.data.map((row) => (
                    <tr key={row.id}>
                      <td className={styles.muted}>{formatDateTime(row.occurredAt)}</td>
                      <td className={styles.mono}>{row.action}</td>
                      <td>{row.reason ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </>
  );
}

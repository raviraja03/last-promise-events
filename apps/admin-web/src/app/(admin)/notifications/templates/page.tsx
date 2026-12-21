import Link from "next/link";

import { AccessDeniedState, Badge, Card, ErrorState, PageHeader } from "@/components/ui";
import { CHANNEL_LABELS, type TemplateSummary } from "@/lib/api/notification-types";
import { loadPage } from "@/lib/api/staff-admin";
import { requirePermission } from "@/lib/auth/session";

import styles from "../../content.module.css";

export const metadata = { title: "Notification templates" };

const PATH = "/notifications/templates";

export default async function TemplatesPage() {
  const { allowed } = await requirePermission("notifications.templates.read", PATH);
  if (!allowed) return <AccessDeniedState permission="notifications.templates.read" />;

  const result = await loadPage<TemplateSummary[]>("/admin/notifications/templates", PATH);
  if (result.kind === "denied") return <AccessDeniedState permission="notifications.templates.read" />;
  if (result.kind === "error") return <ErrorState reference={result.failure.requestId} />;

  // One row per workflow, its channels side by side.
  const workflows = new Map<string, TemplateSummary[]>();
  for (const template of result.data) {
    workflows.set(template.key, [...(workflows.get(template.key) ?? []), template]);
  }

  return (
    <>
      <PageHeader
        eyebrow="Notifications"
        title="Templates"
        description="The text of every message, per workflow and channel. Workflows whose business module, provider or approval is not ready stay locked and send nothing. WhatsApp is not offered (not approved)."
      />
      <Card title="Workflows">
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Workflow</th>
                <th scope="col">Sent when</th>
                <th scope="col">Channels</th>
              </tr>
            </thead>
            <tbody>
              {[...workflows.entries()].map(([key, templates]) => {
                const first = templates[0]!;
                return (
                  <tr key={key}>
                    <td>
                      {first.name}
                      <div className={styles.muted}>
                        <span className={styles.mono}>{key}</span> · to{" "}
                        {first.audience === "STAFF" ? "staff" : "customers"}
                      </div>
                    </td>
                    <td className={styles.muted}>{first.trigger}</td>
                    <td>
                      <div className={styles.badges}>
                        {templates.map((template) => (
                          <Link
                            key={template.channel}
                            href={`${PATH}/${template.key}/${template.channel}`}
                            title={template.locked ?? undefined}
                          >
                            <Badge
                              tone={template.active ? "success" : template.locked ? "neutral" : "warning"}
                            >
                              {CHANNEL_LABELS[template.channel]}:{" "}
                              {template.active ? "on" : template.locked ? "locked" : "off"}
                              {template.customised ? " · edited" : ""}
                            </Badge>
                          </Link>
                        ))}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}

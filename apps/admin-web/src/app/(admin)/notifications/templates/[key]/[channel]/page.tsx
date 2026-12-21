import { notFound } from "next/navigation";

import { editTemplate, resetTemplate } from "@/app/actions/notifications";
import { ActionForm } from "@/components/forms/ActionForm";
import { type FormField, hidden } from "@/components/forms/fields";
import { AccessDeniedState, Alert, Badge, Card, ErrorState, PageHeader } from "@/components/ui";
import { CHANNEL_LABELS, CHANNELS, type TemplateDetail, TEMPLATE_KEY } from "@/lib/api/notification-types";
import { loadPage } from "@/lib/api/staff-admin";
import { formatDateTime } from "@/lib/api/staff-types";
import { hasPermission, requirePermission } from "@/lib/auth/session";

import crm from "@/components/crm/crm.module.css";
import styles from "../../../../content.module.css";

export const metadata = { title: "Template" };

const LIMITS: Record<string, { subject: number; body: number }> = {
  EMAIL: { subject: 200, body: 5000 },
  SMS: { subject: 0, body: 1000 },
  PUSH: { subject: 65, body: 240 },
};

export default async function TemplatePage({
  params,
}: PageProps<"/notifications/templates/[key]/[channel]">) {
  const { key, channel } = await params;
  if (!TEMPLATE_KEY.test(key) || !(CHANNELS as readonly string[]).includes(channel)) notFound();
  const path = `/notifications/templates/${key}/${channel}`;
  const { session, allowed } = await requirePermission("notifications.templates.read", path);
  if (!allowed) return <AccessDeniedState permission="notifications.templates.read" />;

  const result = await loadPage<TemplateDetail>(`/admin/notifications/templates/${key}/${channel}`, path);
  if (result.kind === "denied") return <AccessDeniedState permission="notifications.templates.read" />;
  if (result.kind === "error") return <ErrorState reference={result.failure.requestId} />;
  const template = result.data;
  const limits = LIMITS[template.channel]!;

  // UX only: apps/api validates the text and refuses to switch on a locked workflow.
  const canManage = hasPermission(session, "notifications.templates.manage");
  const fields: FormField[] = [
    hidden("key", template.key),
    hidden("channel", template.channel),
    hidden("version", String(template.version)),
    ...(template.channel === "SMS"
      ? []
      : [
          {
            name: "subject",
            label: template.channel === "PUSH" ? "Title" : "Subject",
            defaultValue: template.subject ?? "",
            maxLength: limits.subject,
            required: true,
            hint: "One line. Secret values (codes, links) are not allowed here.",
          } satisfies FormField,
        ]),
    {
      name: "body",
      label: "Message",
      type: "textarea",
      rows: template.channel === "EMAIL" ? 12 : 4,
      defaultValue: template.body,
      maxLength: limits.body,
      required: true,
      hint: "Insert values as {{name}}, from the list on the right. Unknown names are refused.",
    },
    ...(template.channel === "SMS"
      ? [
          {
            name: "dltTemplateId",
            label: "DLT template ID",
            defaultValue: template.dltTemplateId ?? "",
            inputMode: "numeric" as const,
            maxLength: 30,
            hint: "The ID of this exact text as registered on the DLT portal (10 to 30 digits). Needed to send.",
          } satisfies FormField,
        ]
      : []),
    {
      name: "active",
      label: "Sending",
      type: "select",
      defaultValue: template.active ? "true" : "false",
      options: [
        { value: "true", label: "On: send for new events" },
        { value: "false", label: "Off: send nothing" },
      ],
      ...(template.locked ? { hint: `Locked: ${template.locked}` } : {}),
    },
    {
      name: "intent",
      label: "Action",
      type: "select",
      defaultValue: "preview",
      options: [
        { value: "preview", label: "Preview with example values (does not save)" },
        { value: "save", label: "Save" },
      ],
    },
  ];

  return (
    <>
      <PageHeader
        eyebrow={`Notifications · Templates · ${CHANNEL_LABELS[template.channel]}`}
        title={template.name}
        description={template.description}
      />
      {template.locked ? <Alert tone="info">{template.locked}</Alert> : null}
      <div className={styles.columns}>
        <div className={styles.stack}>
          <Card
            title="Current text"
            description={
              template.customised
                ? `Edited${template.updatedByName ? ` by ${template.updatedByName}` : ""} ${formatDateTime(template.updatedAt)} (version ${template.version}).`
                : "The built-in text."
            }
          >
            <div className={styles.badges}>
              <Badge tone={template.active ? "success" : "neutral"}>{template.active ? "On" : "Off"}</Badge>
              <Badge>{template.audience === "STAFF" ? "To staff" : "To customers"}</Badge>
              {template.attachments === "ticket-qr" ? <Badge>QR codes attached</Badge> : null}
            </div>
            <p className={styles.muted}>Sent when: {template.trigger}</p>
            <h3>Preview with example values</h3>
            {template.preview.subject ? (
              <p>
                <strong>{template.preview.subject}</strong>
              </p>
            ) : null}
            <p className={crm.preLine}>{template.preview.body}</p>
          </Card>
          {canManage ? (
            <Card
              title="Edit"
              description="Preview first, then choose Save. Messages already queued keep the text they were created with."
            >
              <ActionForm action={editTemplate} submitLabel="Go" fields={fields} />
            </Card>
          ) : null}
          {canManage && template.customised ? (
            <Card title="Reset" description="Go back to the built-in text and its default on or off setting.">
              <ActionForm
                action={resetTemplate}
                submitLabel="Reset to built-in text"
                variant="secondary"
                confirmMessage="Discard the edited text?"
                fields={[
                  hidden("key", template.key),
                  hidden("channel", template.channel),
                  hidden("version", String(template.version)),
                ]}
              />
            </Card>
          ) : null}
        </div>
        <div className={styles.stack}>
          <Card title="Values" description="What this workflow fills in. Secret values never appear in logs.">
            <dl className={styles.definition}>
              {template.variables.map((variable) => (
                <div key={variable.name}>
                  <dt className={styles.mono}>
                    {`{{${variable.name}}}`}
                    {variable.secret ? " (secret)" : ""}
                    {variable.optional ? " (optional)" : ""}
                  </dt>
                  <dd>
                    {variable.description}
                    {variable.example ? <div className={styles.muted}>e.g. {variable.example}</div> : null}
                  </dd>
                </div>
              ))}
            </dl>
          </Card>
          <Card title="Built-in text">
            {template.defaults.subject ? (
              <p>
                <strong>{template.defaults.subject}</strong>
              </p>
            ) : null}
            <p className={crm.preLine}>{template.defaults.body}</p>
          </Card>
        </div>
      </div>
    </>
  );
}

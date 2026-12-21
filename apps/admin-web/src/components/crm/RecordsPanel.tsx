import { addNote, closeFollowUp, scheduleFollowUp, uploadAttachment } from "@/app/actions/records";
import { ActionForm } from "@/components/forms/ActionForm";
import { hidden } from "@/components/forms/fields";
import { Badge, Card, EmptyState } from "@/components/ui";
import type { Attachment, FollowUp, Note, StaffOption } from "@/lib/api/crm-types";
import { staffApi } from "@/lib/api/staff-admin";
import { formatDateTime } from "@/lib/api/staff-types";
import { formatBytes } from "@/lib/catalogue-format";

import styles from "./crm.module.css";

type SubjectType = "enquiry" | "lead" | "customer" | "project";

/**
 * Internal notes, follow-ups and private files for one record. apps/api decides who may read or add
 * them (the same access as the record itself); `canWrite` only hides forms the caller cannot use.
 */
export async function RecordsPanel({
  subjectType,
  subjectId,
  path,
  canWrite,
  assignees,
}: {
  subjectType: SubjectType;
  subjectId: string;
  path: string;
  canWrite: boolean;
  assignees?: readonly StaffOption[] | null;
}) {
  const query = new URLSearchParams({ subjectType, subjectId });
  const hasFollowUps = subjectType === "enquiry" || subjectType === "lead";
  const hasFiles = subjectType !== "customer";
  const [notes, followUps, files] = await Promise.all([
    staffApi<Note[]>(`/admin/crm/notes?${query}`),
    hasFollowUps ? staffApi<FollowUp[]>(`/admin/crm/follow-ups/for?${query}`) : null,
    hasFiles ? staffApi<Attachment[]>(`/admin/crm/attachments?${query}`) : null,
  ]);
  const subject = [hidden("subjectType", subjectType), hidden("subjectId", subjectId), hidden("path", path)];

  return (
    <>
      {followUps ? (
        <Card title="Follow-ups" description="Calls and tasks to come back to. Times are India time.">
          {!followUps.ok ? (
            <p className={styles.muted}>Follow-ups could not be loaded.</p>
          ) : followUps.data.length === 0 ? (
            <EmptyState title="No follow-ups" />
          ) : (
            <ul className={styles.list}>
              {followUps.data.map((item) => (
                <li key={item.id}>
                  <div>
                    <strong>{item.title}</strong>{" "}
                    <Badge tone={item.status === "OPEN" ? (item.overdue ? "danger" : "warning") : "neutral"}>
                      {item.status === "OPEN"
                        ? item.overdue
                          ? "Overdue"
                          : "Open"
                        : item.status.toLowerCase()}
                    </Badge>
                  </div>
                  <div className={styles.muted}>
                    Due {formatDateTime(item.dueAt)} · {item.assignee?.fullName ?? "Unassigned"}
                  </div>
                  {item.notes ? <div>{item.notes}</div> : null}
                  {item.outcome ? <div className={styles.muted}>Outcome: {item.outcome}</div> : null}
                  {item.status === "OPEN" && canWrite ? (
                    <details className={styles.inlineDetails}>
                      <summary>Close</summary>
                      <ActionForm
                        action={closeFollowUp}
                        submitLabel="Save"
                        variant="secondary"
                        hideOnDone
                        fields={[
                          hidden("id", item.id),
                          hidden("version", String(item.version)),
                          hidden("path", path),
                          {
                            name: "outcomeKind",
                            label: "Result",
                            type: "select",
                            options: [
                              { value: "done", label: "Done" },
                              { value: "cancel", label: "Cancel it" },
                            ],
                          },
                          {
                            name: "outcome",
                            label: "Outcome or reason",
                            type: "textarea",
                            required: true,
                            maxLength: 1000,
                            hint: "A cancel reason needs 5 to 500 characters.",
                          },
                        ]}
                      />
                    </details>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
          {canWrite ? (
            <details className={styles.inlineDetails}>
              <summary>Schedule a follow-up</summary>
              <ActionForm
                action={scheduleFollowUp}
                submitLabel="Schedule"
                fields={[
                  ...subject,
                  { name: "title", label: "What", required: true, maxLength: 160 },
                  { name: "dueAt", label: "Due", type: "datetime-local", required: true },
                  ...(assignees?.length
                    ? [
                        {
                          name: "assigneeId",
                          label: "For",
                          type: "select" as const,
                          options: [
                            { value: "", label: "Me" },
                            ...assignees.map((s) => ({ value: s.id, label: s.fullName })),
                          ],
                        },
                      ]
                    : []),
                  { name: "notes", label: "Notes", type: "textarea", maxLength: 1000 },
                ]}
              />
            </details>
          ) : null}
        </Card>
      ) : null}

      <Card
        title="Internal notes"
        description="Visible to staff who can see this record; never to the customer."
      >
        {!notes.ok ? (
          <p className={styles.muted}>Notes could not be loaded.</p>
        ) : notes.data.length === 0 ? (
          <EmptyState title="No notes yet" />
        ) : (
          <ul className={styles.list}>
            {notes.data.map((note) => (
              <li key={note.id}>
                <div className={styles.preLine}>{note.body}</div>
                <div className={styles.muted}>
                  {note.author?.fullName ?? "A former staff member"} · {formatDateTime(note.createdAt)}
                </div>
              </li>
            ))}
          </ul>
        )}
        {canWrite ? (
          <ActionForm
            action={addNote}
            submitLabel="Add note"
            variant="secondary"
            fields={[
              ...subject,
              { name: "body", label: "Note", type: "textarea", required: true, maxLength: 5000 },
            ]}
          />
        ) : null}
      </Card>

      {files ? (
        <Card
          title="Files"
          description="Private PDFs and images (briefs, floor plans, quotes). Downloads only."
        >
          {!files.ok ? (
            <p className={styles.muted}>Files could not be loaded.</p>
          ) : files.data.length === 0 ? (
            <EmptyState title="No files" />
          ) : (
            <ul className={styles.list}>
              {files.data.map((file) => (
                <li key={file.id}>
                  <a href={`/crm/attachments/${file.id}/file`} download>
                    {file.originalName}
                  </a>
                  <div className={styles.muted}>
                    {formatBytes(file.byteSize)} · {file.uploadedBy?.fullName ?? "A former staff member"} ·{" "}
                    {formatDateTime(file.createdAt)}
                  </div>
                </li>
              ))}
            </ul>
          )}
          {canWrite ? (
            <ActionForm
              action={uploadAttachment}
              submitLabel="Upload"
              variant="secondary"
              fields={[
                ...subject,
                {
                  name: "file",
                  label: "File",
                  type: "file",
                  required: true,
                  accept: "application/pdf,image/jpeg,image/png,image/webp",
                },
              ]}
            />
          ) : null}
        </Card>
      ) : null}
    </>
  );
}

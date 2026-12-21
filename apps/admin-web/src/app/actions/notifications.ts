"use server";

import { idOf, pathOf, submit } from "@/lib/api/crm-form";
import { FormReader, mutate } from "@/lib/api/mutate";
import { CHANNELS, TEMPLATE_KEY } from "@/lib/api/notification-types";
import { staffApi } from "@/lib/api/staff-admin";
import { messageOf } from "@/lib/auth/staff-api";
import type { FormState } from "@/lib/forms";

/**
 * Notification actions (Phase 9, D27). apps/api enforces notifications.templates.manage and
 * notifications.manage, validates every template variable, refuses to switch on a workflow that is not
 * ready, and audits each change. Nothing here sends a message.
 */

function templatePath(read: FormReader): string {
  const key = read.text("key");
  const channel = read.text("channel");
  if (!TEMPLATE_KEY.test(key) || !(CHANNELS as readonly string[]).includes(channel)) {
    read.fail("key", "This template could not be identified; reload the page.");
    return "";
  }
  return `/admin/notifications/templates/${key}/${channel}`;
}

function templateText(read: FormReader) {
  const channel = read.text("channel");
  const subject = channel === "SMS" ? null : read.text("subject");
  // Keep the body's own line breaks; FormReader trims only the ends.
  const body = read.text("body");
  if (!body) read.fail("body", "The message cannot be empty.");
  return { subject, body };
}

export async function saveTemplate(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const path = templatePath(read);
  const text = templateText(read);
  const channel = read.text("channel");
  return submit(
    read,
    "PUT",
    path,
    {
      ...text,
      active: read.flag("active"),
      dltTemplateId: channel === "SMS" ? read.optional("dltTemplateId") : null,
      version: read.version(),
    },
    "Template saved. New messages use it from now on; messages already queued keep their own text.",
    ["/notifications/templates", `/notifications/templates/${read.text("key")}/${channel}`],
  );
}

/** The template editor's one form: "preview" renders the text with example values, "save" stores it. */
export async function editTemplate(state: FormState, formData: FormData): Promise<FormState> {
  return formData.get("intent") === "save" ? saveTemplate(state, formData) : previewTemplate(state, formData);
}

/** Renders the unsaved text with example values; the result is shown as the form's message. */
export async function previewTemplate(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const path = templatePath(read);
  const text = templateText(read);
  const invalid = read.failed();
  if (invalid) return invalid;
  const result = await staffApi<{
    valid: boolean;
    problems: Record<string, string>;
    rendered: { subject: string | null; body: string };
  }>(`${path}/preview`, { method: "POST", body: text });
  if (!result.ok) return { tone: "danger", message: messageOf(result) };
  const { valid, problems, rendered } = result.data;
  if (!valid) {
    return {
      tone: "danger",
      message: "This text would be refused.",
      fieldErrors: Object.fromEntries(Object.entries(problems).map(([name, problem]) => [name, [problem]])),
    };
  }
  const subject = rendered.subject ? `Subject: ${rendered.subject}\n\n` : "";
  return { tone: "success", message: `${subject}${rendered.body}` };
}

export async function resetTemplate(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const path = templatePath(read);
  return submit(
    read,
    "POST",
    `${path}/reset`,
    { version: read.version() },
    "Template reset to the built-in text.",
    ["/notifications/templates", `/notifications/templates/${read.text("key")}/${read.text("channel")}`],
  );
}

export async function retryMessage(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = idOf(read);
  return submit(
    read,
    "POST",
    `/admin/notifications/messages/${id}/retry`,
    { version: read.version() },
    "Message queued again with a fresh set of attempts.",
    ["/notifications", `/notifications/${id}`, ...pathOf(read)],
  );
}

export async function cancelMessage(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = idOf(read);
  const reason = read.text("reason");
  if (reason.length < 5 || reason.length > 500) read.fail("reason", "Give a reason (5 to 500 characters).");
  return submit(
    read,
    "POST",
    `/admin/notifications/messages/${id}/cancel`,
    { version: read.version(), reason },
    "Message cancelled. It will not be sent.",
    ["/notifications", `/notifications/${id}`],
  );
}

export async function retryFailedMessages(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const templateKey = read.text("templateKey");
  const result = await mutate(
    "POST",
    "/admin/notifications/messages/retry-failed",
    TEMPLATE_KEY.test(templateKey) ? { templateKey } : {},
    "Failed messages queued again.",
    ["/notifications"],
  );
  const data = result.data as { retried?: number; skipped?: number } | undefined;
  if (result.done && data) {
    const skipped = data.skipped
      ? ` ${data.skipped} could not be retried (their one-time secrets expired).`
      : "";
    return { ...result, message: `${data.retried ?? 0} failed message(s) queued again.${skipped}` };
  }
  return result;
}

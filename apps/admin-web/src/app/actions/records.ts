"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { idOf, pathOf, submit, ZONE } from "@/lib/api/crm-form";
import { FormReader } from "@/lib/api/mutate";
import { staffApi } from "@/lib/api/staff-admin";
import { fieldErrorsOf, messageOf } from "@/lib/auth/staff-api";
import type { FormState } from "@/lib/forms";

/**
 * Notes, follow-ups and private files on enquiries, leads, customers and projects (Phase 6, D24).
 * apps/api checks that the caller may see or change the record they belong to.
 */

export async function addNote(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const subjectId = idOf(read, "subjectId");
  const body = { subjectType: read.text("subjectType"), subjectId, body: read.require("body", "Note") };
  return submit(read, "POST", "/admin/crm/notes", body, "Note added.", pathOf(read));
}

export async function scheduleFollowUp(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const subjectId = idOf(read, "subjectId");
  const dueAt = read.instant("dueAt", ZONE, "Due");
  if (!read.text("dueAt")) read.fail("dueAt", "Due is required.");
  const body = {
    subjectType: read.text("subjectType"),
    subjectId,
    title: read.require("title", "Title"),
    notes: read.optional("notes"),
    dueAt,
    ...(read.text("assigneeId") ? { assigneeId: read.text("assigneeId") } : {}),
  };
  return submit(read, "POST", "/admin/crm/follow-ups", body, "Follow-up scheduled.", [
    ...pathOf(read),
    "/crm/follow-ups",
  ]);
}

export async function closeFollowUp(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = idOf(read);
  const done = read.text("outcomeKind") !== "cancel";
  const text = read.require("outcome", done ? "Outcome" : "Reason");
  const body = done ? { outcome: text, version: read.version() } : { reason: text, version: read.version() };
  return submit(
    read,
    "POST",
    `/admin/crm/follow-ups/${id}/${done ? "complete" : "cancel"}`,
    body,
    done ? "Follow-up done." : "Follow-up cancelled.",
    [...pathOf(read), "/crm/follow-ups"],
  );
}

const UPLOAD_TYPES = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);

/** Forwards the file to apps/api, which identifies the type from the bytes and checks the record. */
export async function uploadAttachment(_state: FormState, formData: FormData): Promise<FormState> {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { fieldErrors: { file: ["Choose a PDF or an image."] }, tone: "danger" };
  }
  const read = new FormReader(formData);
  const subjectId = idOf(read, "subjectId");
  const invalid = read.failed();
  if (invalid) return invalid;
  const query = new URLSearchParams({
    subjectType: read.text("subjectType"),
    subjectId,
    fileName: file.name.slice(0, 200),
  });
  const result = await staffApi(`/admin/crm/attachments?${query}`, {
    method: "POST",
    raw: {
      bytes: new Uint8Array(await file.arrayBuffer()),
      contentType: UPLOAD_TYPES.has(file.type) ? file.type : "application/octet-stream",
    },
    timeoutMs: 60_000,
  });
  if (!result.ok) {
    if (result.status === 401) redirect("/login");
    return {
      tone: "danger",
      message: messageOf(result),
      fieldErrors: fieldErrorsOf(result) ?? { file: [messageOf(result)] },
    };
  }
  for (const path of pathOf(read)) revalidatePath(path);
  return { done: true, tone: "success", message: "File attached." };
}

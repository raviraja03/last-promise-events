"use server";

import { redirect } from "next/navigation";

import { idOf, submit } from "@/lib/api/crm-form";
import { FormReader, mutate } from "@/lib/api/mutate";
import {
  SETTABLE_STATUSES,
  STAFF_CHANNELS,
  SUPPORT_CATEGORIES,
  SUPPORT_PRIORITIES,
} from "@/lib/api/support-types";
import type { FormState } from "@/lib/forms";

/**
 * Support ticket actions (Phase 9, D27). apps/api enforces support.tickets.* and the ticket's scope
 * (assigned to me, recorded by me, or all), checks versions, sends the customer e-mails and writes the
 * history and audit trail.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function textBetween(read: FormReader, name: string, min: number, max: number, what: string): string {
  const value = read.text(name);
  if (value.length < min || value.length > max) read.fail(name, `${what} (${min} to ${max} characters).`);
  return value;
}

function choice<T extends string>(read: FormReader, name: string, values: readonly T[], what: string): T {
  const value = read.text(name);
  if (!(values as readonly string[]).includes(value)) read.fail(name, `Choose ${what}.`);
  return value as T;
}

const ticketPaths = (id: string) => ["/support", `/support/${id}`];

/** After a hand-over out of the caller's scope the API returns a receipt: go back to the inbox. */
async function afterHandOver(result: FormState & { data?: unknown }): Promise<FormState> {
  if (result.done && (result.data as { outOfScope?: boolean } | undefined)?.outOfScope) {
    redirect("/support?handedOver=1");
  }
  return result;
}

export async function createSupportTicket(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const email = read.text("email");
  const phone = read.text("phone");
  if (!email && !phone) read.fail("email", "Give an e-mail address or a phone number.");
  const assigneeId = read.text("assigneeId");
  const body = {
    channel: choice(read, "channel", STAFF_CHANNELS, "how the request came in"),
    name: textBetween(read, "name", 2, 160, "The customer's name"),
    ...(email ? { email } : {}),
    ...(phone ? { phone } : {}),
    subject: textBetween(read, "subject", 3, 200, "A subject"),
    category: choice(read, "category", SUPPORT_CATEGORIES, "a category"),
    priority: choice(read, "priority", SUPPORT_PRIORITIES, "a priority"),
    message: textBetween(read, "message", 5, 5000, "What the customer needs"),
    ...(read.text("orderReference") ? { orderReference: read.text("orderReference").toUpperCase() } : {}),
    ...(UUID.test(assigneeId) ? { assigneeId } : {}),
  };
  const result = await submit(read, "POST", "/admin/support/tickets", body, "Request recorded.", [
    "/support",
  ]);
  const created = (result as { data?: { ticket?: { id?: string } } }).data?.ticket?.id;
  if (result.done && created && UUID.test(created)) redirect(`/support/${created}`);
  return result;
}

export async function replyToCustomer(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = idOf(read);
  return submit(
    read,
    "POST",
    `/admin/support/tickets/${id}/replies`,
    { body: textBetween(read, "body", 5, 5000, "Write the reply"), version: read.version() },
    "Reply sent. The customer is e-mailed and the ticket now waits on them.",
    ticketPaths(id),
  );
}

export async function addInternalNote(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = idOf(read);
  return submit(
    read,
    "POST",
    `/admin/support/tickets/${id}/notes`,
    { body: textBetween(read, "body", 5, 5000, "Write the note") },
    "Note added. Only staff can see it.",
    ticketPaths(id),
  );
}

export async function assignTicket(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = idOf(read);
  const assigneeId = read.text("assigneeId");
  if (assigneeId && !UUID.test(assigneeId)) read.fail("assigneeId", "Choose a staff member.");
  const invalid = read.failed();
  if (invalid) return invalid;
  return afterHandOver(
    await mutate(
      "PUT",
      `/admin/support/tickets/${id}/assignee`,
      { assigneeId: assigneeId || null, version: read.version() },
      assigneeId ? "Ticket assigned." : "Ticket unassigned.",
      ticketPaths(id),
    ),
  );
}

export async function setTicketStatus(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = idOf(read);
  return submit(
    read,
    "PUT",
    `/admin/support/tickets/${id}/status`,
    { status: choice(read, "status", SETTABLE_STATUSES, "a status"), version: read.version() },
    "Status updated.",
    ticketPaths(id),
  );
}

export async function setTicketPriority(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = idOf(read);
  const reason = read.text("reason");
  if (reason.length > 500) read.fail("reason", "At most 500 characters.");
  return submit(
    read,
    "PUT",
    `/admin/support/tickets/${id}/priority`,
    {
      priority: choice(read, "priority", SUPPORT_PRIORITIES, "a priority"),
      version: read.version(),
      ...(reason ? { reason } : {}),
    },
    "Priority updated.",
    ticketPaths(id),
  );
}

export async function escalateTicket(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = idOf(read);
  const toStaffId = read.text("toStaffId");
  if (!UUID.test(toStaffId)) read.fail("toStaffId", "Choose the supervisor to escalate to.");
  const reason = textBetween(read, "reason", 5, 500, "Say why it needs a supervisor");
  const invalid = read.failed();
  if (invalid) return invalid;
  return afterHandOver(
    await mutate(
      "POST",
      `/admin/support/tickets/${id}/escalate`,
      { toStaffId, reason, version: read.version() },
      "Escalated. The supervisor is assigned and e-mailed.",
      ticketPaths(id),
    ),
  );
}

export async function resolveTicket(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = idOf(read);
  return submit(
    read,
    "POST",
    `/admin/support/tickets/${id}/resolve`,
    {
      resolution: textBetween(read, "resolution", 5, 2000, "Describe what was done"),
      version: read.version(),
    },
    "Resolved. The customer is e-mailed the resolution.",
    ticketPaths(id),
  );
}

export async function closeTicket(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = idOf(read);
  return submit(
    read,
    "POST",
    `/admin/support/tickets/${id}/close`,
    { version: read.version() },
    "Closed. The customer can no longer write to this ticket.",
    ticketPaths(id),
  );
}

export async function reopenTicket(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = idOf(read);
  return submit(
    read,
    "POST",
    `/admin/support/tickets/${id}/reopen`,
    { reason: textBetween(read, "reason", 5, 500, "Say why it is reopened"), version: read.version() },
    "Reopened.",
    ticketPaths(id),
  );
}

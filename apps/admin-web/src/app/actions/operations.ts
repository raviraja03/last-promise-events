"use server";

import { redirect } from "next/navigation";

import { dayOf, idOf, submit, ZONE } from "@/lib/api/crm-form";
import { FormReader, mutate, reasonOf } from "@/lib/api/mutate";
import { rupeesToMinor } from "@/lib/catalogue-format";
import type { FormState } from "@/lib/forms";

/**
 * Managed-event operations actions (Phase 6, D24). apps/api enforces operations.read / operations.manage /
 * operations.incidents.report, the project team scope, the project and incident lifecycles and the
 * version check. Budgets and expenses are records only: nothing here moves money.
 */

const projectPaths = (id: string) => [
  "/operations",
  `/operations/${id}`,
  "/operations/tasks",
  "/operations/incidents",
];

function amount(read: FormReader, name: string, label: string): number {
  const minor = rupeesToMinor(read.text(name));
  if (minor === null) read.fail(name, `${label}: enter rupees, e.g. 25000 or 2500.50.`);
  return minor ?? 0;
}

function projectFields(read: FormReader) {
  return {
    ...(read.text("name") ? { name: read.text("name") } : {}),
    ...(read.text("managerId") ? { managerId: read.text("managerId") } : {}),
    startsAt: read.instant("startsAt", ZONE, "Starts"),
    endsAt: read.instant("endsAt", ZONE, "Ends"),
    venue: read.optional("venue"),
    city: read.optional("city"),
    guestCount: read.number("guestCount", "Guests"),
    summary: read.optional("summary"),
  };
}

export async function createProject(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const body = { ...projectFields(read), leadId: idOf(read, "leadId") };
  const invalid = read.failed();
  if (invalid) return invalid;
  const result = await mutate("POST", "/admin/operations/projects", body, "Project started.", [
    "/operations",
  ]);
  const created = result.data as { id?: string } | undefined;
  if (result.done && created?.id) redirect(`/operations/${created.id}`);
  return result;
}

export async function updateProject(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = idOf(read);
  const body = { ...projectFields(read), version: read.version() };
  return submit(read, "PATCH", `/admin/operations/projects/${id}`, body, "Project saved.", projectPaths(id));
}

export async function setProjectStatus(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = idOf(read);
  const status = read.require("status", "Status");
  const reason = reasonOf(read, status === "CANCELLED");
  const body = { status, version: read.version(), ...(reason ? { reason } : {}) };
  return submit(
    read,
    "POST",
    `/admin/operations/projects/${id}/status`,
    body,
    "Status changed.",
    projectPaths(id),
    {
      reasonsInMessage: true,
    },
  );
}

export async function addMember(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = idOf(read);
  const body = { staffId: idOf(read, "staffId"), role: read.optional("role") };
  return submit(
    read,
    "POST",
    `/admin/operations/projects/${id}/members`,
    body,
    "Team member added.",
    projectPaths(id),
  );
}

export async function removeMember(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = idOf(read);
  const staffId = idOf(read, "staffId");
  return submit(
    read,
    "DELETE",
    `/admin/operations/projects/${id}/members/${staffId}`,
    undefined,
    "Removed from the team.",
    projectPaths(id),
  );
}

export async function addTask(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = idOf(read);
  const body = {
    title: read.require("title", "Title"),
    description: read.optional("description"),
    assigneeId: read.optional("assigneeId"),
    dueAt: read.instant("dueAt", ZONE, "Due"),
    ...(read.text("priority") ? { priority: read.text("priority") } : {}),
  };
  return submit(
    read,
    "POST",
    `/admin/operations/projects/${id}/tasks`,
    body,
    "Task added.",
    projectPaths(id),
  );
}

export async function setTaskStatus(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = idOf(read);
  const taskId = idOf(read, "taskId");
  const body = { status: read.require("status", "Status"), version: read.version() };
  return submit(
    read,
    "POST",
    `/admin/operations/projects/${id}/tasks/${taskId}/status`,
    body,
    "Task updated.",
    projectPaths(id),
  );
}

export async function addRunSheetItem(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = idOf(read);
  const startsAt = read.instant("startsAt", ZONE, "Starts");
  if (!read.text("startsAt")) read.fail("startsAt", "Starts is required.");
  const body = {
    kind: read.text("kind") || "CUE",
    startsAt,
    endsAt: read.instant("endsAt", ZONE, "Ends"),
    title: read.require("title", "Title"),
    location: read.optional("location"),
    ownerId: read.optional("ownerId"),
    notes: read.optional("notes"),
  };
  return submit(
    read,
    "POST",
    `/admin/operations/projects/${id}/run-sheet`,
    body,
    "Added to the run sheet.",
    projectPaths(id),
  );
}

export async function markRunSheetItem(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = idOf(read);
  const itemId = idOf(read, "itemId");
  return submit(
    read,
    "PATCH",
    `/admin/operations/projects/${id}/run-sheet/${itemId}`,
    { done: read.flag("done") },
    "Run sheet updated.",
    projectPaths(id),
  );
}

export async function removeRunSheetItem(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = idOf(read);
  const itemId = idOf(read, "itemId");
  return submit(
    read,
    "DELETE",
    `/admin/operations/projects/${id}/run-sheet/${itemId}`,
    undefined,
    "Removed from the run sheet.",
    projectPaths(id),
  );
}

export async function addBudgetLine(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = idOf(read);
  const body = {
    category: read.require("category", "Category"),
    description: read.require("description", "Description"),
    estimateMinor: amount(read, "estimate", "Estimate"),
  };
  return submit(
    read,
    "POST",
    `/admin/operations/projects/${id}/budget-lines`,
    body,
    "Budget line added.",
    projectPaths(id),
  );
}

export async function addExpense(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = idOf(read);
  const incurredOn = dayOf(read, "incurredOn", "Date");
  if (!read.text("incurredOn")) read.fail("incurredOn", "Date is required.");
  const body = {
    budgetLineId: read.optional("budgetLineId"),
    category: read.require("category", "Category"),
    description: read.require("description", "Description"),
    amountMinor: amount(read, "amount", "Amount"),
    incurredOn,
    vendorName: read.optional("vendorName"),
    invoiceRef: read.optional("invoiceRef"),
  };
  return submit(
    read,
    "POST",
    `/admin/operations/projects/${id}/expenses`,
    body,
    "Expense recorded.",
    projectPaths(id),
  );
}

export async function voidExpense(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = idOf(read);
  const expenseId = idOf(read, "expenseId");
  return submit(
    read,
    "POST",
    `/admin/operations/projects/${id}/expenses/${expenseId}/void`,
    { reason: reasonOf(read, true) },
    "Expense voided.",
    projectPaths(id),
  );
}

export async function reportIncident(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = idOf(read);
  const occurredAt = read.instant("occurredAt", ZONE, "When");
  if (!read.text("occurredAt")) read.fail("occurredAt", "When is required.");
  const body = {
    title: read.require("title", "Title"),
    description: read.require("description", "What happened"),
    category: read.require("category", "Category"),
    severity: read.require("severity", "Severity"),
    occurredAt,
    location: read.optional("location"),
  };
  return submit(
    read,
    "POST",
    `/admin/operations/projects/${id}/incidents`,
    body,
    "Incident reported.",
    projectPaths(id),
  );
}

export async function updateIncident(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = idOf(read);
  const incidentId = idOf(read, "incidentId");
  const body = {
    ...(read.text("status") ? { status: read.text("status") } : {}),
    ...(read.text("severity") ? { severity: read.text("severity") } : {}),
    ...(formData.has("assigneeId") ? { assigneeId: read.optional("assigneeId") } : {}),
    ...(read.text("resolution") ? { resolution: read.text("resolution") } : {}),
    version: read.version(),
  };
  return submit(
    read,
    "PATCH",
    `/admin/operations/projects/${id}/incidents/${incidentId}`,
    body,
    "Incident updated.",
    projectPaths(id),
  );
}

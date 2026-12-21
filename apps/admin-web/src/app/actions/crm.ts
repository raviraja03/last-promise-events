"use server";

import { redirect } from "next/navigation";

import { dayOf, idOf, submit, ZONE } from "@/lib/api/crm-form";
import { FormReader, mutate, reasonOf } from "@/lib/api/mutate";
import { rupeesToMinor } from "@/lib/catalogue-format";
import type { FormState } from "@/lib/forms";

/**
 * Customer, lead and proposal actions (Phase 6, D24). apps/api enforces customers.* / leads.* /
 * proposals.*, the caller's scope (a sales executive reaches only the leads assigned to them and their
 * customers), duplicate detection, the pipeline and proposal rules, totals and the version check.
 */

const MAX_ITEM_ROWS = 100;

function money(read: FormReader, name: string, label: string, required = false): number | null {
  const text = read.text(name);
  if (!text) {
    if (required) read.fail(name, `${label} is required.`);
    return null;
  }
  const minor = rupeesToMinor(text);
  if (minor === null) read.fail(name, `${label}: enter rupees, e.g. 250000 or 2500.50.`);
  return minor;
}

// ─── Customers ──────────────────────────────────────────────────────────────────────────────────────

function customerFields(read: FormReader) {
  return {
    kind: read.text("kind") || "INDIVIDUAL",
    fullName: read.require("fullName", "Name"),
    companyName: read.optional("companyName"),
    email: read.optional("email"),
    phone: read.optional("phone"),
    city: read.optional("city"),
  };
}

export async function createCustomer(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const body = { ...customerFields(read), allowDuplicate: read.flag("allowDuplicate") };
  const invalid = read.failed();
  if (invalid) return invalid;
  const result = await mutate("POST", "/admin/customers", body, "Customer created.", ["/customers"]);
  const created = result.data as { id?: string } | undefined;
  if (result.done && created?.id) redirect(`/customers/${created.id}`);
  return result;
}

export async function updateCustomer(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = idOf(read);
  const body = {
    ...customerFields(read),
    allowDuplicate: read.flag("allowDuplicate"),
    version: read.version(),
  };
  return submit(read, "PATCH", `/admin/customers/${id}`, body, "Customer saved.", [
    "/customers",
    `/customers/${id}`,
  ]);
}

export async function addInteraction(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = idOf(read);
  const occurredAt = read.instant("occurredAt", ZONE, "When");
  if (!read.text("occurredAt")) read.fail("occurredAt", "When is required.");
  const body = {
    kind: read.require("kind", "Kind"),
    direction: read.require("direction", "Direction"),
    summary: read.require("summary", "Summary"),
    occurredAt,
    leadId: read.optional("leadId"),
  };
  const revalidate = [`/customers/${id}`, ...(body.leadId ? [`/crm/leads/${body.leadId}`] : [])];
  return submit(read, "POST", `/admin/customers/${id}/interactions`, body, "Interaction logged.", revalidate);
}

export async function mergeCustomer(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = idOf(read);
  const body = {
    duplicateId: idOf(read, "duplicateId"),
    version: read.version(),
    reason: reasonOf(read, true),
  };
  return submit(read, "POST", `/admin/customers/${id}/merge`, body, "Profiles merged.", [
    "/customers",
    `/customers/${id}`,
  ]);
}

// ─── Leads ──────────────────────────────────────────────────────────────────────────────────────────

function leadFields(read: FormReader) {
  return {
    title: read.require("title", "Title"),
    ...(read.text("source") ? { source: read.text("source") } : {}),
    sourceDetail: read.optional("sourceDetail"),
    eventType: read.optional("eventType"),
    eventDate: dayOf(read, "eventDate", "Event date"),
    city: read.optional("city"),
    guestCount: read.number("guestCount", "Guests"),
    budgetMinor: money(read, "budget", "Budget"),
    expectedCloseOn: dayOf(read, "expectedCloseOn", "Expected close"),
  };
}

export async function createLead(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const customerId = read.text("customerId");
  const body = {
    ...leadFields(read),
    ...(customerId
      ? { customerId }
      : {
          customer: {
            kind: read.text("kind") || "INDIVIDUAL",
            fullName: read.require("fullName", "Customer name"),
            companyName: read.optional("companyName"),
            email: read.optional("email"),
            phone: read.optional("phone"),
            city: read.optional("customerCity"),
          },
        }),
    allowDuplicate: read.flag("allowDuplicate"),
    ...(read.text("assigneeId") ? { assigneeId: read.text("assigneeId") } : {}),
  };
  const invalid = read.failed();
  if (invalid) return invalid;
  const result = await mutate("POST", "/admin/leads", body, "Lead created.", ["/crm/leads", "/customers"]);
  const created = result.data as { id?: string } | undefined;
  if (result.done && created?.id) redirect(`/crm/leads/${created.id}`);
  return result;
}

const leadPaths = (id: string) => ["/crm/leads", `/crm/leads/${id}`];

export async function updateLead(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = idOf(read);
  const body = { ...leadFields(read), version: read.version() };
  return submit(read, "PATCH", `/admin/leads/${id}`, body, "Lead saved.", leadPaths(id));
}

export async function assignLead(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = idOf(read);
  const reason = reasonOf(read, false);
  const body = {
    assigneeId: read.optional("assigneeId"),
    version: read.version(),
    ...(reason ? { reason } : {}),
  };
  return submit(read, "POST", `/admin/leads/${id}/assign`, body, "Assignment saved.", leadPaths(id));
}

export async function moveLead(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = idOf(read);
  const stage = read.require("stage", "Stage");
  const reason = reasonOf(read, stage === "LOST");
  const body = { stage, version: read.version(), ...(reason ? { reason } : {}) };
  return submit(
    read,
    "POST",
    `/admin/leads/${id}/stage`,
    body,
    "Stage changed.",
    [...leadPaths(id), "/enquiries"],
    {
      reasonsInMessage: true,
    },
  );
}

export async function addRequirement(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = idOf(read);
  const body = {
    category: read.require("category", "Category"),
    description: read.require("description", "Description"),
    quantity: read.number("quantity", "Quantity"),
    ...(read.text("status") ? { status: read.text("status") } : {}),
  };
  return submit(read, "POST", `/admin/leads/${id}/requirements`, body, "Requirement added.", leadPaths(id));
}

export async function setRequirementStatus(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = idOf(read);
  const requirementId = idOf(read, "requirementId");
  const body = { status: read.require("status", "Status") };
  return submit(
    read,
    "PATCH",
    `/admin/leads/${id}/requirements/${requirementId}`,
    body,
    "Requirement updated.",
    leadPaths(id),
  );
}

export async function removeRequirement(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = idOf(read);
  const requirementId = idOf(read, "requirementId");
  return submit(
    read,
    "DELETE",
    `/admin/leads/${id}/requirements/${requirementId}`,
    undefined,
    "Requirement removed.",
    leadPaths(id),
  );
}

// ─── Proposals ──────────────────────────────────────────────────────────────────────────────────────

function proposalFields(read: FormReader) {
  return {
    title: read.require("title", "Title"),
    validUntil: dayOf(read, "validUntil", "Valid until"),
    introduction: read.optional("introduction"),
    terms: read.optional("terms"),
  };
}

const proposalPaths = (id: string) => ["/crm/proposals", `/crm/proposals/${id}`];

export async function createProposal(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const leadId = idOf(read, "leadId");
  const body = proposalFields(read);
  const invalid = read.failed();
  if (invalid) return invalid;
  const result = await mutate("POST", `/admin/leads/${leadId}/proposals`, body, "Proposal drafted.", [
    "/crm/proposals",
    `/crm/leads/${leadId}`,
  ]);
  const created = result.data as { id?: string } | undefined;
  if (result.done && created?.id) redirect(`/crm/proposals/${created.id}`);
  return result;
}

export async function updateProposal(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = idOf(read);
  const body = { ...proposalFields(read), version: read.version() };
  return submit(read, "PATCH", `/admin/proposals/${id}`, body, "Proposal saved.", proposalPaths(id));
}

/** Line items arrive as numbered rows (item0Description, item0Quantity, …); blank rows are skipped. */
export async function replaceProposalItems(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = idOf(read);
  const items: { description: string; quantity: number; unitPriceMinor: number; taxRateBp: number }[] = [];
  for (let row = 0; row < MAX_ITEM_ROWS; row += 1) {
    const prefix = `item${row}`;
    if (!formData.has(`${prefix}Description`)) break;
    if (!read.text(`${prefix}Description`) && !read.text(`${prefix}Price`)) continue;
    const description = read.require(`${prefix}Description`, "Description");
    const quantity = read.number(`${prefix}Quantity`, "Quantity") ?? 1;
    const unitPriceMinor = money(read, `${prefix}Price`, "Unit price", true) ?? 0;
    const taxText = read.text(`${prefix}Tax`) || "0";
    let taxRateBp = 0;
    if (!/^\d{1,3}(\.\d{1,2})?$/.test(taxText) || Number(taxText) > 100) {
      read.fail(`${prefix}Tax`, "Tax: a percentage from 0 to 100, e.g. 18.");
    } else {
      taxRateBp = Math.round(Number(taxText) * 100);
    }
    items.push({ description, quantity, unitPriceMinor, taxRateBp });
  }
  const body = { items, version: read.version() };
  return submit(read, "PUT", `/admin/proposals/${id}/items`, body, "Line items saved.", proposalPaths(id));
}

export async function proposalAction(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = idOf(read);
  const leadId = read.text("leadId");
  const version = read.version();
  const revalidate = [...proposalPaths(id), ...(leadId ? [`/crm/leads/${leadId}`] : []), "/crm/leads"];
  switch (read.text("action")) {
    case "send":
      return submit(read, "POST", `/admin/proposals/${id}/send`, { version }, "Marked as sent.", revalidate, {
        reasonsInMessage: true,
      });
    case "accept":
    case "reject":
      return submit(
        read,
        "POST",
        `/admin/proposals/${id}/decision`,
        {
          outcome: read.text("action") === "accept" ? "ACCEPTED" : "REJECTED",
          note: read.optional("note"),
          version,
        },
        "Decision recorded.",
        revalidate,
      );
    case "revise":
      return submit(
        read,
        "POST",
        `/admin/proposals/${id}/revise`,
        { version },
        "New revision opened.",
        revalidate,
      );
    case "withdraw":
      return submit(
        read,
        "POST",
        `/admin/proposals/${id}/withdraw`,
        { reason: reasonOf(read, true), version },
        "Proposal withdrawn.",
        revalidate,
      );
    default:
      return { tone: "danger", message: "Unknown action." };
  }
}

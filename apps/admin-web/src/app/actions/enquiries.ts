"use server";

import { redirect } from "next/navigation";

import { dayOf, idOf, submit } from "@/lib/api/crm-form";
import { FormReader, mutate, reasonOf } from "@/lib/api/mutate";
import type { FormState } from "@/lib/forms";

/**
 * Enquiry actions (Phase 6, D24). apps/api enforces enquiries.manage / enquiries.assign / leads.create,
 * the caller's scope (assigned enquiries for sales executives), the status rules and the version check,
 * and records the history. Website enquiries keep arriving through the existing website flow unchanged.
 */

const paths = (id: string) => ["/enquiries", `/enquiries/${id}`];

export async function createEnquiry(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  if (!read.flag("consentToContact")) {
    read.fail("consentToContact", "Confirm the customer agreed to be contacted.");
  }
  const body = {
    customerName: read.require("customerName", "Customer name"),
    customerEmail: read.require("customerEmail", "E-mail"),
    customerPhone: read.require("customerPhone", "Phone"),
    preferredContactMethod: read.text("preferredContactMethod") || "phone",
    companyName: read.optional("companyName"),
    serviceCategory: read.require("serviceCategory", "Service"),
    eventType: read.require("eventType", "Event type"),
    eventDate: dayOf(read, "eventDate", "Event date"),
    dateFlexible: read.flag("dateFlexible"),
    eventCity: read.require("eventCity", "City"),
    eventLocation: read.optional("eventLocation"),
    expectedGuests: read.number("expectedGuests", "Guests"),
    estimatedBudget: read.optional("estimatedBudget"),
    venueStatus: read.text("venueStatus") || "undecided",
    eventDescription: read.optional("eventDescription"),
    consentToContact: true,
    source: read.require("source", "Source"),
    sourceDetail: read.optional("sourceDetail"),
    ...(read.text("priority") ? { priority: read.text("priority") } : {}),
    ...(read.text("assigneeId") ? { assigneeId: read.text("assigneeId") } : {}),
  };
  const invalid = read.failed();
  if (invalid) return invalid;
  const result = await mutate("POST", "/admin/enquiries", body, "Enquiry recorded.", ["/enquiries"]);
  const created = result.data as { id?: string } | undefined;
  if (result.done && created?.id) redirect(`/enquiries/${created.id}`);
  return result;
}

export async function triageEnquiry(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = idOf(read);
  const body = {
    priority: read.require("priority", "Priority"),
    source: read.require("source", "Source"),
    sourceDetail: read.optional("sourceDetail"),
    version: read.version(),
  };
  return submit(read, "PATCH", `/admin/enquiries/${id}`, body, "Enquiry updated.", paths(id));
}

export async function assignEnquiry(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = idOf(read);
  const body = { assigneeId: read.optional("assigneeId"), version: read.version() };
  return submit(read, "POST", `/admin/enquiries/${id}/assign`, body, "Assignment saved.", paths(id));
}

export async function setEnquiryStatus(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = idOf(read);
  const status = read.require("status", "Status");
  const reason = reasonOf(read, status === "LOST");
  const body = { status, fromStatus: read.text("fromStatus"), ...(reason ? { reason } : {}) };
  return submit(read, "POST", `/admin/enquiries/${id}/status`, body, "Status changed.", paths(id), {
    reasonsInMessage: true,
  });
}

/** Creates a lead (and, unless an existing profile is chosen, a customer) from the enquiry. */
export async function convertEnquiry(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = idOf(read);
  const customerId = read.text("customerId");
  const body = {
    ...(read.text("title") ? { title: read.text("title") } : {}),
    ...(customerId ? { customerId } : {}),
    allowDuplicate: read.flag("allowDuplicate"),
    version: read.version(),
  };
  const invalid = read.failed();
  if (invalid) return invalid;
  const result = await mutate("POST", `/admin/enquiries/${id}/convert`, body, "Lead created.", [
    ...paths(id),
    "/crm/leads",
    "/customers",
  ]);
  const converted = result.data as { leadId?: string } | undefined;
  if (result.done && converted?.leadId) redirect(`/crm/leads/${converted.leadId}`);
  return result;
}

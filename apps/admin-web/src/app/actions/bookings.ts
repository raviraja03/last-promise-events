"use server";

import { redirect } from "next/navigation";

import { idOf, pathOf, submit } from "@/lib/api/crm-form";
import { FormReader, mutate } from "@/lib/api/mutate";
import type { FormState } from "@/lib/forms";

/**
 * Booking and payment actions (Phase 7, D25). apps/api enforces bookings.create / bookings.manage,
 * payments.reconcile, the caller's city or event scope, seat availability, per-order limits and the
 * version check, and records the history and audit trail. Nothing here can mark a booking paid: only the
 * gateway's signed webhook (or reconciliation against the gateway) does.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const GATEWAY_ORDER = /^fake_order_[A-Za-z0-9_-]{12}$/;

export async function createBooking(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const eventId = idOf(read, "eventId");
  const items: { ticketTypeId: string; quantity: number }[] = [];
  let firstQuantity = "buyerName";
  for (const name of new Set(formData.keys())) {
    if (!name.startsWith("qty_")) continue;
    if (firstQuantity === "buyerName") firstQuantity = name;
    const ticketTypeId = name.slice(4);
    const quantity = read.number(name, "Quantity");
    if (!UUID.test(ticketTypeId) || !quantity) continue;
    items.push({ ticketTypeId, quantity });
  }
  if (items.length === 0) read.fail(firstQuantity, "Choose at least one ticket.");
  const body = {
    eventId,
    buyer: {
      name: read.require("buyerName", "Buyer name"),
      email: read.require("buyerEmail", "E-mail"),
      phone: read.require("buyerPhone", "Phone"),
    },
    items,
    // Rendered once per form: a double submit replays the same booking instead of holding seats twice.
    idempotencyKey: read.require("idempotencyKey", "Form key"),
  };
  const invalid = read.failed();
  if (invalid) return invalid;
  // Seat and limit refusals name item paths the form has no inputs for, so their reasons go in the message.
  const result = await mutate("POST", "/admin/bookings", body, "Booking created.", ["/bookings"], {
    reasonsInMessage: true,
  });
  const created = result.data as { id?: string } | undefined;
  if (result.done && created?.id) redirect(`/bookings/${created.id}`);
  return result;
}

export async function cancelBooking(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = idOf(read);
  const reason = read.text("reason");
  if (reason.length < 5 || reason.length > 500) {
    read.fail("reason", "Give a reason (5 to 500 characters); it is recorded in the history.");
  }
  return submit(
    read,
    "POST",
    `/admin/bookings/${id}/cancel`,
    { reason, version: read.version() },
    "Booking cancelled; its seats are back on sale.",
    ["/bookings", `/bookings/${id}`],
  );
}

export async function expireHolds(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const result = await mutate("POST", "/admin/bookings/expire-holds", {}, "Overdue holds expired.", [
    "/bookings",
    ...pathOf(read),
  ]);
  const expired = (result.data as { expired?: number } | undefined)?.expired;
  return result.done ? { ...result, message: `${expired ?? 0} overdue hold(s) expired.` } : result;
}

/**
 * DEVELOPMENT ONLY: plays the buyer's payment on the fake gateway's checkout. apps/api refuses this
 * route in production and with any real gateway; the result still arrives as a signed webhook.
 */
export async function simulatePayment(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const providerOrderId = read.text("providerOrderId");
  if (!GATEWAY_ORDER.test(providerOrderId)) read.fail("providerOrderId", "Unknown gateway order.");
  const outcome = read.text("outcome") === "failed" ? "failed" : "captured";
  return submit(
    read,
    "POST",
    `/dev/fake-gateway/orders/${providerOrderId}/pay`,
    { outcome, method: "upi", deliver: read.text("deliver") !== "false" },
    outcome === "captured" ? "Payment simulated (captured)." : "Payment simulated (failed).",
    ["/bookings", "/payments", ...pathOf(read)],
  );
}

export async function runReconciliation(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const result = await mutate("POST", "/admin/payments/reconciliation/run", {}, "Reconciliation finished.", [
    "/payments",
    "/payments/reconciliation",
    "/bookings",
    ...pathOf(read),
  ]);
  if (!result.done) return result;
  const run = result.data as { checked: number; applied: number; issues: number; unreachable: number };
  return {
    ...result,
    message: `Checked ${run.checked} unpaid gateway order(s): ${run.applied} payment(s) applied, ${run.issues} new issue(s), ${run.unreachable} unreachable.`,
  };
}

export async function resolveIssue(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = idOf(read);
  const resolution = read.text("resolution");
  if (resolution.length < 5 || resolution.length > 1000) {
    read.fail("resolution", "Describe what was done (5 to 1000 characters).");
  }
  return submit(
    read,
    "POST",
    `/admin/payments/reconciliation/issues/${id}/resolve`,
    { resolution, version: read.version() },
    "Issue resolved.",
    ["/payments/reconciliation", ...pathOf(read)],
  );
}

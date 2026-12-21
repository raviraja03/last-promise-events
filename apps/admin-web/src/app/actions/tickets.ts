"use server";

import { redirect } from "next/navigation";

import { idOf, pathOf, submit } from "@/lib/api/crm-form";
import { FormReader } from "@/lib/api/mutate";
import { staffApi } from "@/lib/api/staff-admin";
import type { CheckInMethod, ScanOutcome } from "@/lib/api/ticket-types";
import { messageOf } from "@/lib/auth/staff-api";
import type { FormState } from "@/lib/forms";

/**
 * Ticket and check-in actions (Phase 8, D26). apps/api enforces tickets.cancel, checkin.scan and
 * checkin.undo, the caller's event scope, the gate window, the version check and single admission, and
 * writes the check-in log and audit trail. Nothing here decides whether a ticket is admitted.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function reasonOf(read: FormReader): string {
  const reason = read.text("reason");
  if (reason.length < 5 || reason.length > 500) {
    read.fail("reason", "Give a reason (5 to 500 characters); it is recorded in the audit trail.");
  }
  return reason;
}

export async function cancelTicket(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = idOf(read);
  return submit(
    read,
    "POST",
    `/admin/tickets/${id}/cancel`,
    { reason: reasonOf(read), version: read.version() },
    "Ticket cancelled. Its QR code no longer admits anyone; no money moves and the seat stays sold.",
    ["/tickets", `/tickets/${id}`, ...pathOf(read)],
  );
}

export async function reissueTicket(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = idOf(read);
  return submit(
    read,
    "POST",
    `/admin/tickets/${id}/reissue`,
    { reason: reasonOf(read), version: read.version() },
    "Ticket reissued. The old QR code stopped working; the buyer's booking link shows the new one.",
    ["/tickets", `/tickets/${id}`],
  );
}

export async function undoCheckIn(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = idOf(read);
  return submit(
    read,
    "POST",
    `/admin/check-in/entries/${id}/undo`,
    { reason: reasonOf(read) },
    "Admission undone. The ticket can be scanned again.",
    ["/tickets", ...pathOf(read)],
  );
}

export type ScanReply = { ok: true; outcome: ScanOutcome } | { ok: false; message: string };

/**
 * One scan or typed ticket number from the gate scanner. Returns the API's verdict for the scanner to
 * show; the API checks and logs every attempt, admitted or refused.
 */
export async function scanTicket(eventId: string, code: string, method: CheckInMethod): Promise<ScanReply> {
  if (!UUID.test(eventId)) return { ok: false, message: "Unknown event." };
  const trimmed = typeof code === "string" ? code.trim().slice(0, 200) : "";
  if (!trimmed) return { ok: false, message: "Scan a ticket or type its number." };
  const result = await staffApi<ScanOutcome>(`/admin/check-in/events/${eventId}/scan`, {
    method: "POST",
    body: { code: trimmed, method: method === "MANUAL" ? "MANUAL" : "SCAN" },
  });
  if (result.ok) return { ok: true, outcome: result.data };
  if (result.status === 401) redirect(`/login?next=${encodeURIComponent(`/check-in/${eventId}`)}`);
  if (result.status === 429) return { ok: false, message: "Too many scans in a minute. Wait a moment." };
  return { ok: false, message: messageOf(result) };
}

"use server";

import { redirect } from "next/navigation";

import type { City } from "@/lib/api/catalogue-types";
import { FormReader, mutate, reasonOf } from "@/lib/api/mutate";
import { staffApi } from "@/lib/api/staff-admin";
import { rupeesToMinor } from "@/lib/catalogue-format";
import type { FormState } from "@/lib/forms";

/**
 * Event catalogue actions (Phase 5). apps/api enforces events.create / events.update / events.publish /
 * events.archive / tickets.manage, the caller's city and event scope, the lifecycle, the version check
 * and every validation rule, and records audit and status history. Times are entered in the event's own
 * time zone and sent as ISO instants.
 */

const eventPaths = (id: string) => ["/events", `/events/${id}`];
const MAX_SCHEDULE_ROWS = 50;
const MAX_GALLERY_ROWS = 30;

/** The zone times are entered in: the form's time zone, else the city's, else India. */
async function zoneFor(read: FormReader): Promise<string> {
  const explicit = read.text("timezone");
  if (explicit) return explicit;
  const cityId = read.text("cityId");
  if (cityId) {
    const cities = await staffApi<City[]>("/admin/cities");
    const city = cities.ok ? cities.data.find((item) => item.id === cityId) : undefined;
    if (city) return city.timezone;
  }
  return "Asia/Kolkata";
}

function eventBody(read: FormReader, zone: string) {
  const startsAt = read.instant("startsAt", zone, "Starts");
  const endsAt = read.instant("endsAt", zone, "Ends");
  if (!read.text("startsAt")) read.fail("startsAt", "Starts is required.");
  if (!read.text("endsAt")) read.fail("endsAt", "Ends is required.");
  return {
    title: read.require("title", "Title"),
    summary: read.require("summary", "Summary"),
    categoryId: read.require("categoryId", "Category"),
    cityId: read.require("cityId", "City"),
    venueId: read.optional("venueId"),
    ...(read.text("timezone") ? { timezone: read.text("timezone") } : {}),
    ...(read.text("slug") ? { slug: read.text("slug") } : {}),
    startsAt,
    endsAt,
    capacity: read.number("capacity", "Capacity"),
  };
}

export async function createEvent(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const body = eventBody(read, await zoneFor(read));
  const invalid = read.failed();
  if (invalid) return invalid;
  const result = await mutate("POST", "/admin/events", body, "Draft created.", ["/events"]);
  const created = result.data as { id?: string } | undefined;
  if (result.done && created?.id) redirect(`/events/${created.id}`);
  return result;
}

export async function updateEvent(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = read.text("id");
  const body = {
    ...eventBody(read, await zoneFor(read)),
    version: read.version(),
    description: read.text("description"),
    coverMediaId: read.optional("coverMediaId"),
    seoTitle: read.optional("seoTitle"),
    seoDescription: read.optional("seoDescription"),
    tagIds: read.all("tagIds"),
  };
  const invalid = read.failed();
  if (invalid) return invalid;
  return mutate("PATCH", `/admin/events/${id}`, body, "Event saved.", eventPaths(id));
}

export async function replaceSchedule(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = read.text("id");
  const zone = read.text("timezone") || "Asia/Kolkata";
  const items = [];
  for (let row = 0; row < MAX_SCHEDULE_ROWS; row++) {
    const title = read.text(`s${row}_title`);
    const startsAt = read.text(`s${row}_startsAt`);
    const endsAt = read.text(`s${row}_endsAt`);
    if (!title && !startsAt && !endsAt) continue;
    if (!title) read.fail(`s${row}_title`, "Give this session a title, or clear the row.");
    items.push({
      title,
      description: read.optional(`s${row}_description`),
      startsAt: read.instant(`s${row}_startsAt`, zone, "Starts") ?? "",
      endsAt: read.instant(`s${row}_endsAt`, zone, "Ends") ?? "",
    });
    if (!startsAt) read.fail(`s${row}_startsAt`, "Starts is required.");
    if (!endsAt) read.fail(`s${row}_endsAt`, "Ends is required.");
  }
  const invalid = read.failed();
  if (invalid) return invalid;
  return mutate(
    "PUT",
    `/admin/events/${id}/schedule`,
    { version: read.version(), items },
    "Schedule saved.",
    eventPaths(id),
  );
}

export async function replaceGallery(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = read.text("id");
  const items = [];
  for (let row = 0; row < MAX_GALLERY_ROWS; row++) {
    const mediaId = read.text(`g${row}_mediaId`);
    const videoUrl = read.text(`g${row}_videoUrl`);
    const caption = read.optional(`g${row}_caption`);
    if (mediaId && videoUrl) read.fail(`g${row}_videoUrl`, "Choose an image or a video link, not both.");
    else if (mediaId) items.push({ kind: "IMAGE" as const, mediaId, caption });
    else if (videoUrl) items.push({ kind: "VIDEO" as const, videoUrl, caption });
  }
  const invalid = read.failed();
  if (invalid) return invalid;
  return mutate(
    "PUT",
    `/admin/events/${id}/gallery`,
    { version: read.version(), items },
    "Gallery saved.",
    eventPaths(id),
  );
}

function ticketBody(read: FormReader, zone: string) {
  const priceMinor = rupeesToMinor(read.text("price"));
  if (priceMinor === null) read.fail("price", "Enter a price in rupees, e.g. 1499 or 1499.50 (0 for free).");
  return {
    name: read.require("name", "Name"),
    kind: read.require("kind", "Kind"),
    description: read.optional("description"),
    priceMinor: priceMinor ?? 0,
    capacity: read.number("capacity", "Quantity") ?? 0,
    minPerOrder: read.number("minPerOrder", "Minimum per order") ?? 1,
    maxPerOrder: read.number("maxPerOrder", "Maximum per order") ?? 10,
    salesStartAt: read.instant("salesStartAt", zone, "Sales start"),
    salesEndAt: read.instant("salesEndAt", zone, "Sales end"),
    sortOrder: read.number("sortOrder", "Sort order") ?? 0,
    isActive: read.flag("isActive"),
  };
}

export async function saveTicketType(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = read.text("id");
  const ticketTypeId = read.text("ticketTypeId");
  const body = ticketBody(read, read.text("timezone") || "Asia/Kolkata");
  if (!read.text("capacity")) read.fail("capacity", "Quantity is required.");
  const invalid = read.failed();
  if (invalid) return invalid;
  return ticketTypeId
    ? mutate(
        "PATCH",
        `/admin/events/${id}/ticket-types/${ticketTypeId}`,
        body,
        "Ticket type saved.",
        eventPaths(id),
      )
    : mutate("POST", `/admin/events/${id}/ticket-types`, body, "Ticket type added.", eventPaths(id));
}

const ACTIONS: Record<string, { path: string; reason: boolean; done: string }> = {
  submit: { path: "submit-review", reason: false, done: "Sent for review." },
  withdraw: { path: "withdraw", reason: false, done: "Withdrawn to draft." },
  reject: { path: "reject", reason: true, done: "Returned to draft." },
  publish: { path: "publish", reason: false, done: "Published." },
  unpublish: { path: "unpublish", reason: true, done: "Unpublished." },
  archive: { path: "archive", reason: true, done: "Archived." },
};

export async function transitionEvent(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = read.text("id");
  const action = ACTIONS[read.text("action")];
  if (!action) return { tone: "danger", message: "Unknown action." };
  const reason = reasonOf(read, action.reason);
  const invalid = read.failed();
  if (invalid) return invalid;
  return mutate(
    "POST",
    `/admin/events/${id}/${action.path}`,
    { version: read.version(), ...(reason ? { reason } : {}) },
    action.done,
    eventPaths(id),
    { reasonsInMessage: true },
  );
}

export async function duplicateEvent(_state: FormState, formData: FormData): Promise<FormState> {
  const id = new FormReader(formData).text("id");
  const result = await mutate("POST", `/admin/events/${id}/duplicate`, {}, "Copied.", ["/events"]);
  const copy = result.data as { id?: string } | undefined;
  if (result.done && copy?.id) redirect(`/events/${copy.id}`);
  return result;
}

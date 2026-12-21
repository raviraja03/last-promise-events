"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { staffApi } from "@/lib/api/staff-admin";
import { FormReader, mutate } from "@/lib/api/mutate";
import { fieldErrorsOf, messageOf } from "@/lib/auth/staff-api";
import type { FormState } from "@/lib/forms";

/**
 * Catalogue reference data and the media library (Phase 5). apps/api checks `catalogue.manage` /
 * `media.upload`, validates every field, sniffs uploaded bytes and writes the audit record.
 */

const VENUE_PATHS = ["/catalogue/venues"];
const TAXONOMY_PATHS = ["/catalogue/taxonomy"];

export async function saveCity(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = read.text("id");
  const body = {
    name: read.require("name", "Name"),
    state: read.require("state", "State"),
    ...(read.text("slug") ? { slug: read.text("slug") } : {}),
    ...(read.text("timezone") ? { timezone: read.text("timezone") } : {}),
    ...(id ? { isActive: read.flag("isActive") } : {}),
  };
  const invalid = read.failed();
  if (invalid) return invalid;
  return id
    ? mutate("PATCH", `/admin/cities/${id}`, body, "City saved.", VENUE_PATHS)
    : mutate("POST", "/admin/cities", body, "City added.", VENUE_PATHS);
}

export async function saveVenue(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = read.text("id");
  const body = {
    ...(id ? {} : { cityId: read.require("cityId", "City") }),
    name: read.require("name", "Name"),
    ...(read.text("slug") ? { slug: read.text("slug") } : {}),
    addressLine1: read.require("addressLine1", "Address"),
    addressLine2: read.optional("addressLine2"),
    locality: read.optional("locality"),
    pin: read.require("pin", "PIN code"),
    latitude: read.decimal("latitude", "Latitude"),
    longitude: read.decimal("longitude", "Longitude"),
    capacity: read.number("capacity", "Capacity"),
    facilities: read
      .text("facilities")
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean),
    accessibilityNotes: read.optional("accessibilityNotes"),
    mapUrl: read.optional("mapUrl"),
    ...(id ? { isActive: read.flag("isActive") } : {}),
  };
  const invalid = read.failed();
  if (invalid) return invalid;
  return id
    ? mutate("PATCH", `/admin/venues/${id}`, body, "Venue saved.", VENUE_PATHS)
    : mutate("POST", "/admin/venues", body, "Venue added.", VENUE_PATHS);
}

export async function saveCategory(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = read.text("id");
  const body = {
    name: read.require("name", "Name"),
    parentId: read.optional("parentId"),
    ...(read.text("slug") ? { slug: read.text("slug") } : {}),
    description: read.optional("description"),
    sortOrder: read.number("sortOrder", "Sort order") ?? 0,
    ...(id ? { isActive: read.flag("isActive") } : {}),
  };
  const invalid = read.failed();
  if (invalid) return invalid;
  return id
    ? mutate("PATCH", `/admin/categories/${id}`, body, "Category saved.", TAXONOMY_PATHS)
    : mutate("POST", "/admin/categories", body, "Category added.", TAXONOMY_PATHS);
}

export async function saveTag(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const id = read.text("id");
  const body = {
    name: read.require("name", "Name"),
    ...(read.text("slug") ? { slug: read.text("slug") } : {}),
  };
  const invalid = read.failed();
  if (invalid) return invalid;
  return id
    ? mutate("PATCH", `/admin/tags/${id}`, body, "Tag saved.", TAXONOMY_PATHS)
    : mutate("POST", "/admin/tags", body, "Tag added.", TAXONOMY_PATHS);
}

const UPLOAD_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

/** Forwards the file's bytes to apps/api, which checks the real type from the bytes, size and dimensions. */
export async function uploadMedia(_state: FormState, formData: FormData): Promise<FormState> {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { fieldErrors: { file: ["Choose an image to upload."] }, tone: "danger" };
  }
  const read = new FormReader(formData);
  const query = new URLSearchParams({ fileName: file.name.slice(0, 200) });
  const altText = read.text("altText");
  if (altText) query.set("altText", altText);
  const result = await staffApi(`/admin/media?${query}`, {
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
  revalidatePath("/media");
  return { done: true, tone: "success", message: "Image uploaded." };
}

export async function saveAltText(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  return mutate(
    "PATCH",
    `/admin/media/${read.text("id")}`,
    { altText: read.optional("altText") },
    "Alt text saved.",
    ["/media"],
  );
}

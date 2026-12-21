"use server";

import { redirect } from "next/navigation";

import { FormReader, mutate, reasonOf } from "@/lib/api/mutate";
import { CMS_ZONE, type CmsCollection, isCmsCollection } from "@/lib/cms-collections";
import type { FormState } from "@/lib/forms";

/**
 * CMS actions (Phase 5). apps/api enforces cms.manage (write, archive) and cms.publish (publish,
 * unpublish, and any edit of live content), the version check and the publishing rules, and writes the
 * audit record.
 */

function bodyOf(collection: CmsCollection, read: FormReader, isNew: boolean): Record<string, unknown> {
  switch (collection) {
    case "pages":
      return {
        ...(isNew ? { kind: read.require("kind", "Type") } : {}),
        title: read.require("title", "Title"),
        ...(read.text("slug") ? { slug: read.text("slug") } : {}),
        summary: read.optional("summary"),
        body: read.text("body"),
        coverMediaId: read.optional("coverMediaId"),
        seoTitle: read.optional("seoTitle"),
        seoDescription: read.optional("seoDescription"),
      };
    case "banners":
      return {
        title: read.require("title", "Title"),
        subtitle: read.optional("subtitle"),
        mediaId: read.require("mediaId", "Image"),
        linkUrl: read.optional("linkUrl"),
        placement: read.require("placement", "Placement"),
        sortOrder: read.number("sortOrder", "Sort order") ?? 0,
        startsAt: read.instant("startsAt", CMS_ZONE, "Show from"),
        endsAt: read.instant("endsAt", CMS_ZONE, "Show until"),
      };
    case "faqs":
      return {
        question: read.require("question", "Question"),
        answer: read.require("answer", "Answer"),
        topic: read.optional("topic"),
        sortOrder: read.number("sortOrder", "Sort order") ?? 0,
      };
    case "testimonials":
      return {
        authorName: read.require("authorName", "Customer name"),
        authorTitle: read.optional("authorTitle"),
        quote: read.require("quote", "Quote"),
        mediaId: read.optional("mediaId"),
        consentConfirmed: read.flag("consentConfirmed"),
        sortOrder: read.number("sortOrder", "Sort order") ?? 0,
      };
  }
}

export async function saveCmsItem(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const collection = read.text("collection");
  if (!isCmsCollection(collection)) return { tone: "danger", message: "Unknown content type." };
  const id = read.text("id");
  const body = bodyOf(collection, read, !id);
  const invalid = read.failed();
  if (invalid) return invalid;
  const list = `/cms/${collection}`;
  if (id) {
    return mutate("PATCH", `/admin/cms/${collection}/${id}`, { ...body, version: read.version() }, "Saved.", [
      list,
      `${list}/${id}`,
    ]);
  }
  const result = await mutate("POST", `/admin/cms/${collection}`, body, "Draft created.", [list]);
  const created = result.data as { id?: string } | undefined;
  if (result.done && created?.id) redirect(`${list}/${created.id}`);
  return result;
}

const ACTIONS: Record<string, { reason: boolean; done: string }> = {
  publish: { reason: false, done: "Published." },
  unpublish: { reason: true, done: "Unpublished." },
  archive: { reason: true, done: "Archived." },
};

export async function transitionCmsItem(_state: FormState, formData: FormData): Promise<FormState> {
  const read = new FormReader(formData);
  const collection = read.text("collection");
  const actionKey = read.text("action");
  const action = ACTIONS[actionKey];
  if (!isCmsCollection(collection) || !action) return { tone: "danger", message: "Unknown action." };
  const id = read.text("id");
  const reason = reasonOf(read, action.reason);
  const invalid = read.failed();
  if (invalid) return invalid;
  return mutate(
    "POST",
    `/admin/cms/${collection}/${id}/${actionKey}`,
    { version: read.version(), ...(reason ? { reason } : {}) },
    action.done,
    [`/cms/${collection}`, `/cms/${collection}/${id}`],
    { reasonsInMessage: true },
  );
}

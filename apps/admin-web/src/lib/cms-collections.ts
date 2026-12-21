import type { FormField } from "@/components/forms/fields";

import type { CmsItem } from "./api/catalogue-types";
import { isoToZonedLocal } from "./catalogue-format";

/**
 * The four CMS collections apps/api serves under /admin/cms/<collection> (Phase 5). One lifecycle for all:
 * DRAFT → PUBLISHED ⇄ UNPUBLISHED, DRAFT/UNPUBLISHED → ARCHIVED. Banner windows are entered in India time.
 */

export const CMS_COLLECTIONS = ["pages", "banners", "faqs", "testimonials"] as const;
export type CmsCollection = (typeof CMS_COLLECTIONS)[number];
export const CMS_ZONE = "Asia/Kolkata";

export const isCmsCollection = (value: string): value is CmsCollection =>
  (CMS_COLLECTIONS as readonly string[]).includes(value);

export const PAGE_KINDS = ["PAGE", "POLICY", "BLOG_POST"] as const;
export const BANNER_PLACEMENTS = ["HOME_HERO", "HOME_SECONDARY"] as const;

export const CMS_META: Record<
  CmsCollection,
  { title: string; singular: string; description: string; label: (item: CmsItem) => string }
> = {
  pages: {
    title: "Pages, policies and blog",
    singular: "page",
    description: "Content pages, policies and blog posts. Each has its own address and SEO settings.",
    label: (item) => String(item.title ?? "Untitled"),
  },
  banners: {
    title: "Banners",
    singular: "banner",
    description: "Home page banners. A banner shows only while published and inside its display window.",
    label: (item) => String(item.title ?? "Untitled"),
  },
  faqs: {
    title: "FAQs",
    singular: "FAQ",
    description: "Questions and answers shown on the website, grouped by topic.",
    label: (item) => String(item.question ?? "Untitled"),
  },
  testimonials: {
    title: "Testimonials",
    singular: "testimonial",
    description:
      "Customer quotes. A testimonial can be published only after the customer's consent is recorded.",
    label: (item) => String(item.authorName ?? "Untitled"),
  },
};

type Option = { value: string; label: string };
const str = (value: unknown) => (typeof value === "string" ? value : value == null ? "" : String(value));
const enumOptions = (values: readonly string[]) =>
  values.map((value) => ({ value, label: value.replace("_", " ").toLowerCase() }));

/** Form fields for creating (item undefined) or editing an item. */
export function cmsFields(
  collection: CmsCollection,
  item: CmsItem | undefined,
  mediaOptions: readonly Option[],
): FormField[] {
  const value = (name: string) => str(item?.[name]);
  const optionalMedia = [{ value: "", label: "No image" }, ...mediaOptions];
  switch (collection) {
    case "pages":
      return [
        ...(item
          ? []
          : [
              {
                name: "kind",
                label: "Type",
                type: "select" as const,
                options: enumOptions(PAGE_KINDS),
                required: true,
              },
            ]),
        { name: "title", label: "Title", required: true, maxLength: 160, defaultValue: value("title") },
        {
          name: "slug",
          label: "Address (slug)",
          maxLength: 120,
          defaultValue: value("slug"),
          hint: "Lower-case words joined by hyphens. Left blank on a new page, it is made from the title.",
        },
        {
          name: "summary",
          label: "Summary",
          type: "textarea",
          maxLength: 300,
          defaultValue: value("summary"),
        },
        {
          name: "body",
          label: "Body",
          type: "textarea",
          maxLength: 100_000,
          rows: 14,
          defaultValue: value("body"),
          hint: "Plain text or Markdown. Raw HTML is not rendered on the website.",
        },
        {
          name: "coverMediaId",
          label: "Cover image",
          type: "select",
          options: optionalMedia,
          defaultValue: value("coverMediaId"),
        },
        {
          name: "seoTitle",
          label: "SEO title",
          maxLength: 70,
          defaultValue: value("seoTitle"),
          hint: "Up to 70 characters.",
        },
        {
          name: "seoDescription",
          label: "SEO description",
          type: "textarea",
          maxLength: 160,
          defaultValue: value("seoDescription"),
          hint: "Up to 160 characters; shown by search engines.",
        },
      ];
    case "banners":
      return [
        { name: "title", label: "Title", required: true, maxLength: 120, defaultValue: value("title") },
        { name: "subtitle", label: "Subtitle", maxLength: 200, defaultValue: value("subtitle") },
        {
          name: "mediaId",
          label: "Image",
          type: "select",
          required: true,
          options: [{ value: "", label: "Choose an image" }, ...mediaOptions],
          defaultValue: value("mediaId"),
        },
        {
          name: "linkUrl",
          label: "Link",
          maxLength: 500,
          defaultValue: value("linkUrl"),
          hint: "A site path such as /events, or an https:// link.",
        },
        {
          name: "placement",
          label: "Placement",
          type: "select",
          options: enumOptions(BANNER_PLACEMENTS),
          defaultValue: value("placement"),
        },
        {
          name: "sortOrder",
          label: "Sort order",
          inputMode: "numeric",
          defaultValue: value("sortOrder") || "0",
        },
        {
          name: "startsAt",
          label: "Show from (India time)",
          type: "datetime-local",
          defaultValue: isoToZonedLocal(str(item?.startsAt) || null, CMS_ZONE),
        },
        {
          name: "endsAt",
          label: "Show until (India time)",
          type: "datetime-local",
          defaultValue: isoToZonedLocal(str(item?.endsAt) || null, CMS_ZONE),
        },
      ];
    case "faqs":
      return [
        {
          name: "question",
          label: "Question",
          type: "textarea",
          required: true,
          maxLength: 300,
          defaultValue: value("question"),
        },
        {
          name: "answer",
          label: "Answer",
          type: "textarea",
          required: true,
          maxLength: 3000,
          rows: 6,
          defaultValue: value("answer"),
        },
        {
          name: "topic",
          label: "Topic",
          maxLength: 60,
          defaultValue: value("topic"),
          hint: "e.g. Tickets, Refunds, Venues.",
        },
        {
          name: "sortOrder",
          label: "Sort order",
          inputMode: "numeric",
          defaultValue: value("sortOrder") || "0",
        },
      ];
    case "testimonials":
      return [
        {
          name: "authorName",
          label: "Customer name",
          required: true,
          maxLength: 120,
          defaultValue: value("authorName"),
        },
        { name: "authorTitle", label: "Role or event", maxLength: 120, defaultValue: value("authorTitle") },
        {
          name: "quote",
          label: "Quote",
          type: "textarea",
          required: true,
          maxLength: 1000,
          defaultValue: value("quote"),
        },
        {
          name: "mediaId",
          label: "Photo",
          type: "select",
          options: optionalMedia,
          defaultValue: value("mediaId"),
        },
        {
          name: "consentConfirmed",
          label: "Customer consent recorded",
          type: "select",
          options: [
            { value: "false", label: "No" },
            { value: "true", label: "Yes, the customer agreed to publication" },
          ],
          defaultValue: item?.consentConfirmed === true ? "true" : "false",
          hint: "Required before publishing.",
        },
        {
          name: "sortOrder",
          label: "Sort order",
          inputMode: "numeric",
          defaultValue: value("sortOrder") || "0",
        },
      ];
  }
}

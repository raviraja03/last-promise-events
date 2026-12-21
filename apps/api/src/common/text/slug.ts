import { z } from "zod";

/** URL slugs: lower-case ASCII words joined by single hyphens (matches the migration's CHECKs). */
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function slugSchema(max: number) {
  return z
    .string()
    .trim()
    .min(2)
    .max(max)
    .regex(SLUG_PATTERN, "Use lower-case letters, digits and single hyphens (e.g. jaipur-music-night)");
}

/** A slug from free text: diacritics stripped, anything else becomes a hyphen. Empty if nothing usable. */
export function slugify(text: string, max: number): string {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, max)
    .replace(/-+$/g, "");
}

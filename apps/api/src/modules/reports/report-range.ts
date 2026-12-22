import { z } from "zod";

import { invalidFields } from "../../common/http/index.js";

/**
 * Report date ranges (D28.5). Days are calendar days in India Standard Time (Asia/Kolkata, UTC+05:30,
 * no daylight saving): `from` and `to` are inclusive YYYY-MM-DD dates, and a range covers at most
 * 366 days so a request never aggregates more than a year of transactions.
 */
export const REPORT_TIMEZONE = "Asia/Kolkata";
export const MAX_RANGE_DAYS = 366;
const IST_OFFSET_MS = (5 * 60 + 30) * 60_000;
const DAY_MS = 86_400_000;

const isoDate = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD.")
  .refine((value) => {
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
  }, "Not a real date.");

export const rangeQuerySchema = z.object({
  from: isoDate.optional(),
  to: isoDate.optional(),
  eventId: z.uuid().optional(),
});
export type RangeQuery = z.output<typeof rangeQuerySchema>;

export interface ReportRange {
  /** Inclusive first day (IST). */
  readonly from: string;
  /** Inclusive last day (IST). */
  readonly to: string;
  /** The instant `from` starts in IST. */
  readonly start: Date;
  /** The instant after `to` ends in IST (exclusive bound). */
  readonly end: Date;
  /** Every day in the range, for zero-filled series. */
  readonly days: readonly string[];
}

/** Today's date in IST. */
export function istToday(now = new Date()): string {
  return new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** Moves a YYYY-MM-DD date by whole days. */
export function addDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** The instant a YYYY-MM-DD day begins in IST. */
export function istStartOf(day: string): Date {
  return new Date(Date.parse(`${day}T00:00:00Z`) - IST_OFFSET_MS);
}

export interface RangeDefaults {
  /** Days before today the default range starts (default 29: the last 30 days). */
  readonly pastDays?: number;
  /** Days after today the default range ends (default 0). */
  readonly futureDays?: number;
}

/**
 * Resolves `from`/`to` (both optional) into a range. With neither, the last 30 days to today; with one,
 * the other is filled in from the defaults. Rejects `from` after `to` and ranges over 366 days.
 */
export function resolveRange(
  query: Pick<RangeQuery, "from" | "to">,
  now = new Date(),
  defaults: RangeDefaults = {},
): ReportRange {
  const today = istToday(now);
  const past = defaults.pastDays ?? 29;
  const future = defaults.futureDays ?? 0;
  const span = past + future;
  const to = query.to ?? (query.from ? addDays(query.from, span) : addDays(today, future));
  const from = query.from ?? addDays(to, -span);
  if (from > to) throw invalidFields({ from: "The start date must be on or before the end date." });
  const count = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS) + 1;
  if (count > MAX_RANGE_DAYS) {
    throw invalidFields({
      to: `A report covers at most ${MAX_RANGE_DAYS} days; this range covers ${count}.`,
    });
  }
  const days = Array.from({ length: count }, (_, index) => addDays(from, index));
  return { from, to, start: istStartOf(from), end: istStartOf(addDays(to, 1)), days };
}

/** Zero-fills a per-day series so every day of the range has a point, in order. */
export function fillDays<T extends { day: string }>(
  days: readonly string[],
  rows: readonly T[],
  empty: (day: string) => T,
): T[] {
  const byDay = new Map(rows.map((row) => [row.day, row]));
  return days.map((day) => byDay.get(day) ?? empty(day));
}

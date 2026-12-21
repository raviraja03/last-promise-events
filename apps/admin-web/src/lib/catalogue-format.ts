/**
 * Pure helpers for the catalogue and CMS screens (no Next.js imports, so unit tests can load them).
 *
 * Event times are entered as wall-clock times in the event's time zone (a `datetime-local` input has no
 * zone) and sent to apps/api as ISO 8601 instants with an offset. Prices are entered in rupees and sent in
 * paise (`priceMinor`), never as floating-point rupees.
 */

const LOCAL_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/** The zone's offset from UTC in milliseconds at `instant`. */
function offsetAt(instant: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(instant));
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  const wall = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return wall - Math.floor(instant / 1000) * 1000;
}

/**
 * "2027-01-15T18:30" in `timeZone` → "2027-01-15T13:00:00.000Z". Null when the input is not a complete
 * `datetime-local` value or the zone is unknown.
 */
export function zonedLocalToIso(local: string, timeZone: string): string | null {
  const match = LOCAL_PATTERN.exec(local.trim());
  if (!match) return null;
  const [, y, mo, d, h, mi] = match.map(Number) as [number, number, number, number, number, number];
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  if (Number.isNaN(guess)) return null;
  try {
    // Two passes settle the offset across a daylight-saving change.
    let instant = guess - offsetAt(guess, timeZone);
    instant = guess - offsetAt(instant, timeZone);
    return new Date(instant).toISOString();
  } catch {
    return null;
  }
}

/** An ISO instant → the `datetime-local` value showing it in `timeZone` ("" for null). */
export function isoToZonedLocal(iso: string | null | undefined, timeZone: string): string {
  if (!iso) return "";
  const instant = Date.parse(iso);
  if (Number.isNaN(instant)) return "";
  const wall = new Date(instant + offsetAt(instant, timeZone));
  return wall.toISOString().slice(0, 16);
}

/** A readable date and time in the event's zone, e.g. "15 Jan 2027, 6:30 pm". */
export function formatInZone(iso: string | null | undefined, timeZone: string): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone,
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

const RUPEES_PATTERN = /^\d{1,10}(\.\d{1,2})?$/;

/** "1499.5" → 149950 paise. Null for anything that is not a non-negative amount with at most 2 decimals. */
export function rupeesToMinor(value: string): number | null {
  const text = value.trim().replace(/,/g, "");
  if (!RUPEES_PATTERN.test(text)) return null;
  const [whole, fraction = ""] = text.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

/** 149950 → "1499.50" (for form inputs). */
export function minorToRupees(minor: number): string {
  return `${Math.floor(minor / 100)}.${String(minor % 100).padStart(2, "0")}`;
}

/** 149950 → "₹1,499.50"; 0 → "Free". */
export function formatPrice(minor: number): string {
  if (minor === 0) return "Free";
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(minor / 100);
}

/** "1,200" or "" → a whole number, null for blank, or undefined when it is not a whole number. */
export function parseWholeNumber(value: string | null): number | null | undefined {
  const text = (value ?? "").trim().replace(/,/g, "");
  if (text === "") return null;
  return /^\d{1,9}$/.test(text) ? Number(text) : undefined;
}

/** File size for the media library, e.g. "1.4 MB". */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Formatting for customer notifications about a booking (D27). Kept out of the service so it can be
 * unit-tested: amounts are paise (BigInt) and dates are shown in the event's own time zone.
 */

const RUPEES = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** ₹1,000.00 from 100000 paise. Exact for any amount (no floating point on the whole part). */
export function formatRupees(minor: bigint): string {
  const negative = minor < 0n;
  const abs = negative ? -minor : minor;
  const whole = RUPEES.format(Number(abs / 100n)).replace(/\.00$/, "");
  const paise = (abs % 100n).toString().padStart(2, "0");
  return `${negative ? "-" : ""}${whole}.${paise}`;
}

/** "Sat 9 Jan 2027, 7:00 pm" in the event's time zone. */
export function formatEventStart(startsAt: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-IN", {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).formatToParts(startsAt);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("weekday")} ${part("day")} ${part("month")} ${part("year")}, ${part("hour")}:${part("minute")} ${part("dayPeriod").toLowerCase()}`;
}

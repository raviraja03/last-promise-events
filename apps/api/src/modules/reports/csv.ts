/**
 * CSV writing for report exports (D28.6): RFC 4180 quoting, CRLF line ends, and a guard against
 * spreadsheet formula injection (a text cell starting with = + - @ tab or carriage return is
 * prefixed with an apostrophe, the OWASP-recommended neutralisation).
 */

export type Cell = string | number | boolean | null | undefined;

const FORMULA_START = /^[=+\-@\t\r]/;
const NEEDS_QUOTES = /[",\r\n]/;

export function csvCell(value: Cell): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  let text = value;
  if (FORMULA_START.test(text)) text = `'${text}`;
  return NEEDS_QUOTES.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function csvLine(cells: readonly Cell[]): string {
  return `${cells.map(csvCell).join(",")}\r\n`;
}

/** Minor units (paise) as a rupee amount with two decimals, exactly (no floating point). */
export function rupees(minor: unknown): string | null {
  if (minor === null || minor === undefined) return null;
  const value = BigInt(typeof minor === "bigint" ? minor : String(minor).split(".")[0]!);
  const negative = value < 0n;
  const abs = negative ? -value : value;
  return `${negative ? "-" : ""}${abs / 100n}.${(abs % 100n).toString().padStart(2, "0")}`;
}

/** A share in [0, 1] as a percentage with one decimal, or empty. */
export function percent(share: number | null): string | null {
  return share === null ? null : (share * 100).toFixed(1);
}

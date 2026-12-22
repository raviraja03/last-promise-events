import { Prisma } from "../../infrastructure/prisma/index.js";
import type { ScopeFilter } from "../rbac/index.js";
import { REPORT_TIMEZONE } from "./report-range.js";

/**
 * SQL building blocks for the report_* views (D28.3). Every value goes in as a bind parameter; the only
 * raw fragments are the fixed column names below, never user input.
 */

/** A fixed column name, optionally table-qualified ("o.created_at"), quoted for SQL. Constants only. */
export function col(name: string): Prisma.Sql {
  if (!/^[a-z_]+(\.[a-z_]+)?$/.test(name)) throw new Error(`Not a column name: ${name}`);
  return Prisma.raw(
    name
      .split(".")
      .map((part) => `"${part}"`)
      .join("."),
  );
}

const uuidList = (ids: readonly string[]) => Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`));

/**
 * The event scope of a ScopeFilter (GLOBAL, CITY, EVENT) as a WHERE fragment over a view's `city_id`
 * and `event_id` columns, mirroring events' eventScopeWhere: an allow grant with no matching scope
 * assignment covers nothing, and denies always win.
 */
export function eventScopeSql(
  filter: ScopeFilter,
  cityColumn = "city_id",
  eventColumn = "event_id",
): Prisma.Sql {
  const city = col(cityColumn);
  const event = col(eventColumn);
  const parts: Prisma.Sql[] = [];
  if (!filter.allow.global) {
    const any: Prisma.Sql[] = [];
    if (filter.allow.cityIds.length > 0) any.push(Prisma.sql`${city} IN (${uuidList(filter.allow.cityIds)})`);
    if (filter.allow.eventIds.length > 0)
      any.push(Prisma.sql`${event} IN (${uuidList(filter.allow.eventIds)})`);
    parts.push(any.length > 0 ? Prisma.sql`(${Prisma.join(any, " OR ")})` : Prisma.sql`FALSE`);
  }
  if (filter.deny.global) parts.push(Prisma.sql`FALSE`);
  if (filter.deny.cityIds.length > 0)
    parts.push(Prisma.sql`${city} NOT IN (${uuidList(filter.deny.cityIds)})`);
  if (filter.deny.eventIds.length > 0)
    parts.push(Prisma.sql`${event} NOT IN (${uuidList(filter.deny.eventIds)})`);
  return parts.length > 0 ? Prisma.join(parts, " AND ") : Prisma.sql`TRUE`;
}

/** Narrows to one event when the request names one. */
export function eventFilterSql(eventId: string | undefined, column = "event_id"): Prisma.Sql {
  return eventId ? Prisma.sql`${col(column)} = ${eventId}::uuid` : Prisma.sql`TRUE`;
}

/** A timestamp column within [start, end). */
export function withinSql(column: string, start: Date, end: Date): Prisma.Sql {
  return Prisma.sql`${col(column)} >= ${start} AND ${col(column)} < ${end}`;
}

/** The IST calendar day of a timestamp column, as YYYY-MM-DD. */
export function istDaySql(column: string): Prisma.Sql {
  return Prisma.sql`to_char((${col(column)} AT TIME ZONE '${Prisma.raw(REPORT_TIMEZONE)}'), 'YYYY-MM-DD')`;
}

/** An IST timestamp for CSV cells, as YYYY-MM-DD HH:MI (24-hour). */
export function istTimeSql(column: string, alias: string): Prisma.Sql {
  return Prisma.sql`to_char((${col(column)} AT TIME ZONE '${Prisma.raw(REPORT_TIMEZONE)}'), 'YYYY-MM-DD HH24:MI') AS ${col(alias)}`;
}

/** Counts and sums from the database (bigint, numeric or null) as numbers. Minor units stay exact up to 2^53. */
export function num(value: unknown): number {
  if (value === null || value === undefined) return 0;
  return Number(value);
}

/** A share in [0, 1] rounded to 4 places, or null when the denominator is zero (shown as "n/a", never 0%). */
export function ratio(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part / whole) * 10_000) / 10_000 : null;
}

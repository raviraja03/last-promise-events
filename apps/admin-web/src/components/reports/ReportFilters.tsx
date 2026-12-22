import Link from "next/link";

import { Alert, ErrorState } from "@/components/ui";
import type { ApiFailure } from "@/lib/auth/staff-api";
import { EXPORT_LABELS, type ReportAccessInfo, type ReportRange } from "@/lib/api/report-types";

import content from "@/app/(admin)/content.module.css";
import styles from "./reports.module.css";

/**
 * The date-range and event filters shared by every report page (one row above the charts). A plain GET
 * form: the range lives in the URL, so a report can be bookmarked and shared with colleagues who have
 * the same access. Days are IST; the API refuses ranges over 366 days.
 */
export function ReportFilters({
  path,
  range,
  events,
  eventId,
  showEvent = true,
}: {
  path: string;
  range: ReportRange;
  events: ReportAccessInfo["events"];
  eventId?: string;
  showEvent?: boolean;
}) {
  return (
    <form className={content.filters} method="get" action={path}>
      <label>
        From
        <input type="date" name="from" defaultValue={range.from} required />
      </label>
      <label>
        To
        <input type="date" name="to" defaultValue={range.to} required />
      </label>
      {showEvent ? (
        <label>
          Event
          <select name="eventId" defaultValue={eventId ?? ""}>
            <option value="">All events in your access</option>
            {events.map((event) => (
              <option key={event.id} value={event.id}>
                {event.title} · {event.cityName}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <button type="submit" className={styles.apply}>
        Apply
      </button>
      <p className={styles.rangeNote}>
        {range.days} {range.days === 1 ? "day" : "days"}, India Standard Time. At most 366 days.
      </p>
    </form>
  );
}

/** CSV download links for the exports this page offers and the caller may use. */
export function ExportLinks({
  keys,
  available,
  query,
}: {
  keys: readonly string[];
  available: readonly string[];
  query: Record<string, string>;
}) {
  const shown = keys.filter((key) => available.includes(key));
  if (shown.length === 0) return null;
  const search = new URLSearchParams(query).toString();
  return (
    <p className={styles.exports}>
      <span>Download CSV:</span>
      {shown.map((key) => (
        // A plain link, not a client navigation: the route handler streams the file as a download.
        <a key={key} href={`/reports/download/${key}${search ? `?${search}` : ""}`}>
          {EXPORT_LABELS[key] ?? key}
        </a>
      ))}
      <span className={styles.exportNote}>Audited · no customer contact details · at most 50,000 rows</span>
    </p>
  );
}

/** A refused range (422) explains itself and links back to the default; anything else is an error state. */
export function ReportProblem({ failure, path }: { failure: ApiFailure; path: string }) {
  if (failure.status !== 422) return <ErrorState reference={failure.requestId} />;
  const reasons = (failure.details ?? []).map((detail) => detail.message).filter(Boolean);
  return (
    <Alert tone="danger">
      {reasons.length > 0 ? reasons.join(" ") : failure.message}{" "}
      <Link href={path}>Show the default range</Link>
    </Alert>
  );
}

/** A factual note on a figure that is not recorded yet (D28.2), never shown as a zero. */
export function NotRecorded({ label, note }: { label: string; note: string }) {
  return (
    <div className={styles.notRecorded}>
      <dt>{label}</dt>
      <dd>{note}</dd>
    </div>
  );
}

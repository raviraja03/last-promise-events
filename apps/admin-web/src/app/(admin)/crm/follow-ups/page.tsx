import Link from "next/link";

import { closeFollowUp } from "@/app/actions/records";
import { ActionForm } from "@/components/forms/ActionForm";
import { hidden } from "@/components/forms/fields";
import { AccessDeniedState, Badge, Card, EmptyState, ErrorState, PageHeader } from "@/components/ui";
import { oneOf, paramReader } from "@/lib/api/crm-form";
import type { FollowUp } from "@/lib/api/crm-types";
import { loadPage } from "@/lib/api/staff-admin";
import { requirePermission } from "@/lib/auth/session";

import crm from "@/components/crm/crm.module.css";
import styles from "../../content.module.css";

export const metadata = { title: "Follow-up calendar" };

const PATH = "/crm/follow-ups";
const DAY_MS = 86_400_000;
/** India Standard Time has no daylight saving: a fixed +05:30. */
const IST_OFFSET_MS = 330 * 60_000;
const DAYS = 14;

/** Midnight in India, `offset` periods from today (a request-time value, not render state). */
function periodStart(offset: number): Date {
  const nowIst = Date.now() + IST_OFFSET_MS;
  return new Date(nowIst - (nowIst % DAY_MS) - IST_OFFSET_MS + offset * DAYS * DAY_MS);
}

const dayKey = (iso: string) => new Date(Date.parse(iso) + IST_OFFSET_MS).toISOString().slice(0, 10);
const dayTitle = (key: string) =>
  new Intl.DateTimeFormat("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(new Date(`${key}T00:00:00Z`));
const timeOf = (iso: string) =>
  new Intl.DateTimeFormat("en-IN", { timeStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date(iso));
const subjectHref = (item: FollowUp) =>
  item.subjectType === "enquiry" ? `/enquiries/${item.subjectId}` : `/crm/leads/${item.subjectId}`;

function Item({ item, showDay }: { item: FollowUp; showDay?: boolean }) {
  return (
    <li>
      <div>
        <strong>{item.title}</strong>{" "}
        {item.status !== "OPEN" ? <Badge>{item.status.toLowerCase()}</Badge> : null}
        {item.overdue ? <Badge tone="danger">Overdue</Badge> : null}
      </div>
      <div className={crm.muted}>
        {showDay ? `${dayTitle(dayKey(item.dueAt))}, ` : ""}
        {timeOf(item.dueAt)} · <Link href={subjectHref(item)}>{item.subjectLabel}</Link> ·{" "}
        {item.assignee?.fullName ?? "Unassigned"}
      </div>
      {item.notes ? <div>{item.notes}</div> : null}
      {item.status === "OPEN" ? (
        <details className={crm.inlineDetails}>
          <summary>Close</summary>
          <ActionForm
            action={closeFollowUp}
            submitLabel="Save"
            variant="secondary"
            hideOnDone
            fields={[
              hidden("id", item.id),
              hidden("version", String(item.version)),
              hidden("path", PATH),
              {
                name: "outcomeKind",
                label: "Result",
                type: "select",
                options: [
                  { value: "done", label: "Done" },
                  { value: "cancel", label: "Cancel it" },
                ],
              },
              {
                name: "outcome",
                label: "Outcome or reason",
                type: "textarea",
                required: true,
                maxLength: 1000,
              },
            ]}
          />
        </details>
      ) : null}
    </li>
  );
}

export default async function FollowUpsPage({ searchParams }: PageProps<"/crm/follow-ups">) {
  const { allowed } = await requirePermission("crm.tasks.manage", PATH);
  if (!allowed) return <AccessDeniedState permission="crm.tasks.manage" />;

  const text = paramReader(await searchParams);
  const offset = Math.min(26, Math.max(-26, Number.parseInt(text("weeks") || "0", 10) || 0));
  const assignee = oneOf(text("assignee"), ["me"]);
  const from = periodStart(offset);
  const to = new Date(from.getTime() + DAYS * DAY_MS);
  const common: Record<string, string> = assignee ? { assignee } : {};

  const [agenda, overdue] = await Promise.all([
    loadPage<FollowUp[]>(
      `/admin/crm/follow-ups?${new URLSearchParams({ ...common, from: from.toISOString(), to: to.toISOString() })}`,
      PATH,
    ),
    loadPage<FollowUp[]>(
      `/admin/crm/follow-ups?${new URLSearchParams({ ...common, overdue: "true" })}`,
      PATH,
    ),
  ]);
  if (agenda.kind === "denied" || overdue.kind === "denied") {
    return <AccessDeniedState permission="crm.tasks.manage" />;
  }
  if (agenda.kind === "error") return <ErrorState reference={agenda.failure.requestId} />;
  if (overdue.kind === "error") return <ErrorState reference={overdue.failure.requestId} />;

  const days = new Map<string, FollowUp[]>();
  for (const item of agenda.data) {
    const key = dayKey(item.dueAt);
    days.set(key, [...(days.get(key) ?? []), item]);
  }
  const link = (weeks: number) => `${PATH}?${new URLSearchParams({ ...common, weeks: String(weeks) })}`;

  return (
    <>
      <PageHeader
        eyebrow="CRM"
        title="Follow-up calendar"
        description="Calls and tasks scheduled on enquiries and leads, in India time. Schedule new ones from the enquiry or lead."
      />
      <div className={styles.stack}>
        <Card title={`Overdue (${overdue.data.length})`}>
          {overdue.data.length === 0 ? (
            <EmptyState title="Nothing overdue" />
          ) : (
            <ul className={crm.list}>
              {overdue.data.map((item) => (
                <Item key={item.id} item={item} showDay />
              ))}
            </ul>
          )}
        </Card>
        <Card
          title={`${dayTitle(dayKey(from.toISOString()))} to ${dayTitle(dayKey(new Date(to.getTime() - 1).toISOString()))}`}
        >
          <form className={styles.filters} method="get">
            <input type="hidden" name="weeks" value={offset} />
            <label>
              Whose
              <select name="assignee" defaultValue={assignee}>
                <option value="">Everyone I can see</option>
                <option value="me">Mine</option>
              </select>
            </label>
            <button type="submit">Show</button>
          </form>
          <nav className={styles.pager} aria-label="Period">
            <Link href={link(offset - 1)}>Previous two weeks</Link>
            {offset !== 0 ? <Link href={link(0)}>From today</Link> : null}
            <Link href={link(offset + 1)}>Next two weeks</Link>
          </nav>
          {days.size === 0 ? (
            <EmptyState title="No follow-ups in this period" />
          ) : (
            [...days.entries()].map(([key, items]) => (
              <section key={key}>
                <h3>{dayTitle(key)}</h3>
                <ul className={crm.list}>
                  {items.map((item) => (
                    <Item key={item.id} item={item} />
                  ))}
                </ul>
              </section>
            ))
          )}
        </Card>
      </div>
    </>
  );
}

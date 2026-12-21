import Link from "next/link";

import { createEvent } from "@/app/actions/events";
import { ActionForm } from "@/components/forms/ActionForm";
import { AccessDeniedState, Badge, Card, EmptyState, ErrorState, PageHeader } from "@/components/ui";
import {
  type CategoryNode,
  categoryOptions,
  type City,
  EVENT_STATUSES,
  type EventSummary,
  STATUS_BADGE,
  statusLabel,
  type Venue,
} from "@/lib/api/catalogue-types";
import { loadPage, staffApi } from "@/lib/api/staff-admin";
import type { PageMeta } from "@/lib/api/staff-types";
import { hasPermission, requirePermission } from "@/lib/auth/session";
import { formatInZone } from "@/lib/catalogue-format";

import styles from "../content.module.css";

export const metadata = { title: "Events" };

const PATH = "/events";

export default async function EventsPage({ searchParams }: PageProps<"/events">) {
  const { session, allowed } = await requirePermission("events.read", PATH);
  if (!allowed) return <AccessDeniedState permission="events.read" />;

  const params = await searchParams;
  const text = (name: string) =>
    typeof params[name] === "string" ? (params[name] as string).slice(0, 100) : "";
  const q = text("q");
  const status = (EVENT_STATUSES as readonly string[]).includes(text("status")) ? text("status") : "";
  const page = Math.max(1, Number.parseInt(text("page") || "1", 10) || 1);

  const [cities, categories] = await Promise.all([
    staffApi<City[]>("/admin/cities"),
    staffApi<CategoryNode[]>("/admin/categories"),
  ]);
  const cityId = cities.ok && cities.data.some((c) => c.id === text("cityId")) ? text("cityId") : "";
  const categoryId =
    categories.ok && categoryOptions(categories.data, false).some((c) => c.value === text("categoryId"))
      ? text("categoryId")
      : "";
  const filters = {
    ...(q ? { q } : {}),
    ...(status ? { status } : {}),
    ...(cityId ? { cityId } : {}),
    ...(categoryId ? { categoryId } : {}),
  };
  const list = await loadPage<EventSummary[]>(
    `/admin/events?${new URLSearchParams({ ...filters, page: String(page), pageSize: "25" })}`,
    PATH,
  );
  if (list.kind === "denied") return <AccessDeniedState permission="events.read" />;
  if (list.kind === "error") return <ErrorState reference={list.failure.requestId} />;
  const meta = list.meta as PageMeta | undefined;
  const pageLink = (target: number) => `${PATH}?${new URLSearchParams({ ...filters, page: String(target) })}`;

  const canCreate = hasPermission(session, "events.create");
  const venues = canCreate ? await staffApi<Venue[]>("/admin/venues?active=true&pageSize=100") : null;

  return (
    <>
      <PageHeader
        eyebrow="Event Management"
        title="Events"
        description="Events in your scope. A new event starts as a draft; it reaches the website only after review and publishing."
      />
      <div className={styles.columns}>
        <Card title="Events">
          <form className={styles.filters} method="get">
            <label>
              Search
              <input name="q" defaultValue={q} placeholder="Title, slug or tag" maxLength={100} />
            </label>
            <label>
              Status
              <select name="status" defaultValue={status}>
                <option value="">Any</option>
                {EVENT_STATUSES.map((value) => (
                  <option key={value} value={value}>
                    {statusLabel(value)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              City
              <select name="cityId" defaultValue={cityId}>
                <option value="">Any</option>
                {cities.ok
                  ? cities.data.map((city) => (
                      <option key={city.id} value={city.id}>
                        {city.name}
                      </option>
                    ))
                  : null}
              </select>
            </label>
            <label>
              Category
              <select name="categoryId" defaultValue={categoryId}>
                <option value="">Any</option>
                {categories.ok
                  ? categoryOptions(categories.data, false).map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))
                  : null}
              </select>
            </label>
            <button type="submit">Filter</button>
          </form>
          {list.data.length === 0 ? (
            <EmptyState
              title="No events"
              description={
                Object.keys(filters).length ? "No event matches these filters." : "Create the first event."
              }
            />
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">Event</th>
                    <th scope="col">Status</th>
                    <th scope="col">Starts</th>
                    <th scope="col">Where</th>
                    <th scope="col">Tickets</th>
                  </tr>
                </thead>
                <tbody>
                  {list.data.map((event) => (
                    <tr key={event.id}>
                      <td>
                        <Link href={`/events/${event.id}`}>{event.title}</Link>
                        <div className={styles.muted}>{event.category.name}</div>
                      </td>
                      <td>
                        <Badge tone={STATUS_BADGE[event.status]}>{statusLabel(event.status)}</Badge>
                      </td>
                      <td className={styles.muted}>{formatInZone(event.startsAt, event.timezone)}</td>
                      <td>
                        {event.city.name}
                        <div className={styles.muted}>{event.venue?.name ?? "No venue yet"}</div>
                      </td>
                      <td>{event.ticketTypeCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {meta && meta.totalPages > 1 ? (
            <nav className={styles.pager} aria-label="Pages">
              {page > 1 ? <Link href={pageLink(page - 1)}>Previous</Link> : null}
              <span>
                Page {meta.page} of {meta.totalPages} ({meta.totalItems} events)
              </span>
              {page < meta.totalPages ? <Link href={pageLink(page + 1)}>Next</Link> : null}
            </nav>
          ) : null}
        </Card>
        {canCreate ? (
          <Card
            title="Create an event"
            description="Start with the essentials; description, media, schedule and tickets are added on the event's page."
          >
            <ActionForm
              action={createEvent}
              submitLabel="Create draft"
              fields={[
                { name: "title", label: "Title", required: true, maxLength: 160 },
                {
                  name: "summary",
                  label: "Summary",
                  type: "textarea",
                  required: true,
                  maxLength: 300,
                  hint: "10 to 300 characters, shown on event cards.",
                },
                {
                  name: "categoryId",
                  label: "Category",
                  type: "select",
                  required: true,
                  options: [
                    { value: "", label: "Choose a category" },
                    ...(categories.ok ? categoryOptions(categories.data, true) : []),
                  ],
                },
                {
                  name: "cityId",
                  label: "City",
                  type: "select",
                  required: true,
                  options: [
                    { value: "", label: "Choose a city" },
                    ...(cities.ok
                      ? cities.data.filter((c) => c.isActive).map((c) => ({ value: c.id, label: c.name }))
                      : []),
                  ],
                  hint: "You can create events only in cities within your scope.",
                },
                {
                  name: "venueId",
                  label: "Venue",
                  type: "select",
                  options: [
                    { value: "", label: "Decide later" },
                    ...(venues?.ok
                      ? venues.data.map((v) => ({ value: v.id, label: `${v.name} (${v.city.name})` }))
                      : []),
                  ],
                  hint: "The venue must be in the event's city.",
                },
                {
                  name: "startsAt",
                  label: "Starts",
                  type: "datetime-local",
                  required: true,
                  hint: "In the city's local time.",
                },
                { name: "endsAt", label: "Ends", type: "datetime-local", required: true },
                {
                  name: "capacity",
                  label: "Capacity",
                  inputMode: "numeric",
                  hint: "Optional; at most the venue's capacity.",
                },
              ]}
            />
          </Card>
        ) : null}
      </div>
    </>
  );
}

import Link from "next/link";

import {
  duplicateEvent,
  replaceGallery,
  replaceSchedule,
  saveTicketType,
  transitionEvent,
  updateEvent,
} from "@/app/actions/events";
import { ActionForm } from "@/components/forms/ActionForm";
import { type FormField, hidden } from "@/components/forms/fields";
import { AccessDeniedState, Alert, Badge, Card, EmptyState, ErrorState, PageHeader } from "@/components/ui";
import {
  type CategoryNode,
  categoryOptions,
  type City,
  type EventDetail,
  type EventHistory,
  type EventStatus,
  type Media,
  previewUrl,
  STATUS_BADGE,
  statusLabel,
  type Tag,
  TICKET_KINDS,
  type TicketType,
  type Venue,
} from "@/lib/api/catalogue-types";
import { loadPage, staffApi } from "@/lib/api/staff-admin";
import { formatDateTime } from "@/lib/api/staff-types";
import { hasPermission, requirePermission } from "@/lib/auth/session";
import { formatInZone, formatPrice, isoToZonedLocal, minorToRupees } from "@/lib/catalogue-format";

import styles from "../../content.module.css";

export const metadata = { title: "Event" };

type Transition = {
  action: string;
  label: string;
  permission: string;
  reason: boolean;
  variant: "primary" | "secondary" | "danger";
  confirm?: string;
};

/** The lifecycle apps/api enforces (event-rules.ts); shown here only to offer the right buttons. */
const TRANSITIONS: Record<EventStatus, Transition[]> = {
  DRAFT: [
    {
      action: "submit",
      label: "Send for review",
      permission: "events.update",
      reason: false,
      variant: "primary",
    },
    {
      action: "archive",
      label: "Archive",
      permission: "events.archive",
      reason: true,
      variant: "danger",
      confirm: "Archive this event? Archived events cannot be reopened.",
    },
  ],
  IN_REVIEW: [
    {
      action: "publish",
      label: "Publish",
      permission: "events.publish",
      reason: false,
      variant: "primary",
      confirm: "Publish this event on the website now?",
    },
    {
      action: "reject",
      label: "Return to draft",
      permission: "events.publish",
      reason: true,
      variant: "secondary",
    },
    {
      action: "withdraw",
      label: "Withdraw from review",
      permission: "events.update",
      reason: false,
      variant: "secondary",
    },
  ],
  PUBLISHED: [
    {
      action: "unpublish",
      label: "Unpublish",
      permission: "events.publish",
      reason: true,
      variant: "danger",
      confirm: "Take this event off the website?",
    },
  ],
  UNPUBLISHED: [
    {
      action: "publish",
      label: "Publish again",
      permission: "events.publish",
      reason: false,
      variant: "primary",
    },
    {
      action: "archive",
      label: "Archive",
      permission: "events.archive",
      reason: true,
      variant: "danger",
      confirm: "Archive this event? Archived events cannot be reopened.",
    },
  ],
  ARCHIVED: [],
};

const EDITABLE: readonly EventStatus[] = ["DRAFT", "PUBLISHED", "UNPUBLISHED"];
const ACTIVE_OPTIONS = [
  { value: "true", label: "Active (on sale in its window)" },
  { value: "false", label: "Inactive" },
];

function ticketFields(event: EventDetail, ticket?: TicketType): FormField[] {
  const zone = event.timezone;
  return [
    hidden("id", event.id),
    hidden("timezone", zone),
    ...(ticket ? [hidden("ticketTypeId", ticket.id)] : []),
    { name: "name", label: "Name", required: true, maxLength: 80, defaultValue: ticket?.name },
    {
      name: "kind",
      label: "Kind",
      type: "select",
      options: TICKET_KINDS.map((kind) => ({ value: kind, label: kind.replace("_", " ").toLowerCase() })),
      defaultValue: ticket?.kind ?? "GENERAL",
    },
    {
      name: "price",
      label: "Price (₹)",
      inputMode: "text",
      required: true,
      defaultValue: ticket ? minorToRupees(ticket.priceMinor) : "",
      hint: "Base price in rupees, before fees and taxes. Complimentary tickets are free.",
    },
    {
      name: "capacity",
      label: "Quantity",
      inputMode: "numeric",
      required: true,
      defaultValue: ticket ? String(ticket.capacity) : "",
    },
    {
      name: "minPerOrder",
      label: "Minimum per order",
      inputMode: "numeric",
      defaultValue: String(ticket?.minPerOrder ?? 1),
    },
    {
      name: "maxPerOrder",
      label: "Maximum per order",
      inputMode: "numeric",
      defaultValue: String(ticket?.maxPerOrder ?? 10),
    },
    {
      name: "salesStartAt",
      label: `Sales start (${zone})`,
      type: "datetime-local",
      defaultValue: isoToZonedLocal(ticket?.salesStartAt, zone),
      hint: "Blank: on sale as soon as the event is published.",
    },
    {
      name: "salesEndAt",
      label: `Sales end (${zone})`,
      type: "datetime-local",
      defaultValue: isoToZonedLocal(ticket?.salesEndAt, zone),
      hint: "Blank: until the event ends.",
    },
    {
      name: "sortOrder",
      label: "Sort order",
      inputMode: "numeric",
      defaultValue: String(ticket?.sortOrder ?? 0),
    },
    {
      name: "isActive",
      label: "Status",
      type: "select",
      options: ACTIVE_OPTIONS,
      defaultValue: String(ticket?.isActive ?? true),
    },
    {
      name: "description",
      label: "Description",
      type: "textarea",
      maxLength: 500,
      defaultValue: ticket?.description ?? "",
    },
  ];
}

export default async function EventPage({ params }: PageProps<"/events/[id]">) {
  const { id } = await params;
  const path = `/events/${id}`;
  const { session, allowed } = await requirePermission("events.read", path);
  if (!allowed) return <AccessDeniedState permission="events.read" />;
  const loaded = await loadPage<EventDetail>(`/admin/events/${id}`, path);
  if (loaded.kind === "denied") return <AccessDeniedState permission="events.read" />;
  if (loaded.kind === "error") return <ErrorState reference={loaded.failure.requestId} />;
  const event = loaded.data;
  const zone = event.timezone;
  const can = (permission: string) => hasPermission(session, permission);

  const isLive = event.status === "PUBLISHED";
  const canEdit =
    can("events.update") && EDITABLE.includes(event.status) && (!isLive || can("events.publish"));
  const canTickets = can("tickets.manage") && event.status !== "ARCHIVED";
  const [history, cities, categories, venues, tags, media] = await Promise.all([
    staffApi<EventHistory>(`/admin/events/${id}/history`),
    canEdit ? staffApi<City[]>("/admin/cities") : null,
    canEdit ? staffApi<CategoryNode[]>("/admin/categories") : null,
    canEdit ? staffApi<Venue[]>(`/admin/venues?cityId=${event.city.id}&active=true&pageSize=100`) : null,
    canEdit ? staffApi<Tag[]>("/admin/tags") : null,
    canEdit ? staffApi<Media[]>("/admin/media?pageSize=100") : null,
  ]);
  const mediaOptions = media?.ok ? media.data.map((m) => ({ value: m.id, label: m.originalName })) : [];
  const transitions = TRANSITIONS[event.status].filter((t) => can(t.permission));

  const scheduleRows = [...event.schedules, null, null, null];
  const galleryRows = [...event.gallery, null, null, null];

  return (
    <>
      <PageHeader
        eyebrow="Event Management"
        title={event.title}
        description={`${event.category.name} · ${event.city.name}${event.venue ? ` · ${event.venue.name}` : ""} · ${formatInZone(event.startsAt, zone)}`}
        actions={<Badge tone={STATUS_BADGE[event.status]}>{statusLabel(event.status)}</Badge>}
      />
      <div className={styles.wide}>
        <Card title="Publishing">
          {event.readiness.length > 0 ? (
            <Alert tone="warning">
              Before it can be published:
              <ul className={styles.checklist}>
                {event.readiness.map((problem) => (
                  <li key={problem.field + problem.message}>{problem.message}</li>
                ))}
              </ul>
            </Alert>
          ) : event.status !== "ARCHIVED" ? (
            <Alert tone="info">Ready to publish: every publishing check passes.</Alert>
          ) : null}
          <dl className={styles.definition}>
            <dt>Website address</dt>
            <dd className={styles.mono}>/events/{event.slug}</dd>
            <dt>Published</dt>
            <dd>{formatDateTime(event.publishedAt)}</dd>
            <dt>Last changed</dt>
            <dd>
              {formatDateTime(event.updatedAt)} (version {event.version})
            </dd>
          </dl>
          {isLive && can("events.update") && !can("events.publish") ? (
            <Alert tone="info">
              This event is live. Editing it needs the publish permission (events.publish).
            </Alert>
          ) : null}
          <div className={styles.actionsRow}>
            {transitions.map((t) => (
              <ActionForm
                key={t.action}
                action={transitionEvent}
                submitLabel={t.label}
                variant={t.variant}
                confirmMessage={t.confirm}
                fields={[
                  hidden("id", event.id),
                  hidden("version", String(event.version)),
                  hidden("action", t.action),
                  ...(t.reason
                    ? [
                        {
                          name: "reason",
                          label: `Reason to ${t.label.toLowerCase()}`,
                          type: "textarea" as const,
                          required: true,
                          hint: "Recorded in the status history.",
                        },
                      ]
                    : []),
                ]}
              />
            ))}
            {can("events.create") ? (
              <ActionForm
                action={duplicateEvent}
                submitLabel="Duplicate as a new draft"
                variant="secondary"
                fields={[hidden("id", event.id)]}
              />
            ) : null}
          </div>
        </Card>

        <Card title="Details" description={canEdit ? "Dates are in the event's time zone." : undefined}>
          {event.cover ? (
            // eslint-disable-next-line @next/next/no-img-element -- served by admin-web's own route
            <img className={styles.cover} src={previewUrl(event.cover.id)} alt={event.cover.altText ?? ""} />
          ) : null}
          {canEdit ? (
            <ActionForm
              action={updateEvent}
              layout="grid"
              submitLabel={isLive ? "Save live changes" : "Save details"}
              confirmMessage={isLive ? "This event is live. Save the changes to the website now?" : undefined}
              fields={[
                hidden("id", event.id),
                hidden("version", String(event.version)),
                { name: "title", label: "Title", required: true, maxLength: 160, defaultValue: event.title },
                { name: "slug", label: "Address (slug)", maxLength: 120, defaultValue: event.slug },
                {
                  name: "categoryId",
                  label: "Category",
                  type: "select",
                  defaultValue: event.category.id,
                  options: categories?.ok
                    ? categoryOptions(categories.data, false)
                    : [{ value: event.category.id, label: event.category.name }],
                },
                {
                  name: "cityId",
                  label: "City",
                  type: "select",
                  defaultValue: event.city.id,
                  options: cities?.ok
                    ? cities.data.map((c) => ({ value: c.id, label: c.name }))
                    : [{ value: event.city.id, label: event.city.name }],
                },
                {
                  name: "venueId",
                  label: "Venue",
                  type: "select",
                  defaultValue: event.venue?.id ?? "",
                  options: [
                    { value: "", label: "No venue yet" },
                    ...(venues?.ok ? venues.data.map((v) => ({ value: v.id, label: v.name })) : []),
                  ],
                  hint: `Active venues in ${event.city.name}. After changing the city, save, then pick a venue.`,
                },
                {
                  name: "timezone",
                  label: "Time zone",
                  maxLength: 64,
                  defaultValue: zone,
                  hint: "IANA name, e.g. Asia/Kolkata.",
                },
                {
                  name: "startsAt",
                  label: "Starts",
                  type: "datetime-local",
                  required: true,
                  defaultValue: isoToZonedLocal(event.startsAt, zone),
                },
                {
                  name: "endsAt",
                  label: "Ends",
                  type: "datetime-local",
                  required: true,
                  defaultValue: isoToZonedLocal(event.endsAt, zone),
                },
                {
                  name: "capacity",
                  label: "Capacity",
                  inputMode: "numeric",
                  defaultValue: event.capacity == null ? "" : String(event.capacity),
                  hint: event.venue?.capacity ? `The venue holds ${event.venue.capacity}.` : undefined,
                },
                {
                  name: "coverMediaId",
                  label: "Cover image",
                  type: "select",
                  defaultValue: event.cover?.id ?? "",
                  options: [{ value: "", label: "No cover" }, ...mediaOptions],
                  hint: "Upload images in the media library.",
                },
                {
                  name: "tagIds",
                  label: "Tags",
                  type: "select",
                  multiple: true,
                  defaultValues: event.tags.map((t) => t.id),
                  options: tags?.ok ? tags.data.map((t) => ({ value: t.id, label: t.name })) : [],
                  hint: "Hold Ctrl (or ⌘) to choose several; up to 20.",
                },
                {
                  name: "seoTitle",
                  label: "SEO title",
                  maxLength: 70,
                  defaultValue: event.seoTitle ?? "",
                  hint: "Up to 70 characters; defaults to the title.",
                },
                {
                  name: "summary",
                  label: "Summary",
                  type: "textarea",
                  required: true,
                  maxLength: 300,
                  defaultValue: event.summary,
                },
                {
                  name: "description",
                  label: "Description",
                  type: "textarea",
                  maxLength: 20_000,
                  rows: 10,
                  defaultValue: event.description,
                  hint: "At least 50 characters before publishing. Plain text or Markdown.",
                },
                {
                  name: "seoDescription",
                  label: "SEO description",
                  type: "textarea",
                  maxLength: 160,
                  defaultValue: event.seoDescription ?? "",
                  hint: "Up to 160 characters; shown by search engines.",
                },
              ]}
            />
          ) : (
            <dl className={styles.definition}>
              <dt>Summary</dt>
              <dd>{event.summary}</dd>
              <dt>Dates</dt>
              <dd>
                {formatInZone(event.startsAt, zone)} – {formatInZone(event.endsAt, zone)} ({zone})
              </dd>
              <dt>Capacity</dt>
              <dd>{event.capacity ?? "—"}</dd>
              <dt>Tags</dt>
              <dd>{event.tags.map((t) => t.name).join(", ") || "—"}</dd>
              <dt>SEO title</dt>
              <dd>{event.seoTitle ?? "—"}</dd>
              <dt>SEO description</dt>
              <dd>{event.seoDescription ?? "—"}</dd>
            </dl>
          )}
        </Card>

        <Card
          title="Ticket types"
          description="Base prices in rupees, INR only. Booking and payment arrive in a later phase."
        >
          {event.ticketTypes.length === 0 ? (
            <EmptyState
              title="No ticket types"
              description="An event needs at least one active ticket type to be published."
            />
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">Ticket</th>
                    <th scope="col">Price</th>
                    <th scope="col">Quantity</th>
                    <th scope="col">Per order</th>
                    <th scope="col">Sales window</th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {event.ticketTypes.map((ticket) => (
                    <tr key={ticket.id}>
                      <td>
                        <strong>{ticket.name}</strong>
                        <div className={styles.muted}>{ticket.kind.replace("_", " ").toLowerCase()}</div>
                        {canTickets ? (
                          <details className={styles.details}>
                            <summary>Edit</summary>
                            <ActionForm
                              action={saveTicketType}
                              layout="grid"
                              submitLabel="Save ticket type"
                              fields={ticketFields(event, ticket)}
                            />
                          </details>
                        ) : null}
                      </td>
                      <td>{formatPrice(ticket.priceMinor)}</td>
                      <td>{ticket.capacity}</td>
                      <td>
                        {ticket.minPerOrder}–{ticket.maxPerOrder}
                      </td>
                      <td className={styles.muted}>
                        {ticket.salesStartAt ? formatInZone(ticket.salesStartAt, zone) : "On publish"} –{" "}
                        {ticket.salesEndAt ? formatInZone(ticket.salesEndAt, zone) : "Event end"}
                      </td>
                      <td>
                        <Badge tone={ticket.isActive ? "success" : "neutral"}>
                          {ticket.isActive ? "active" : "inactive"}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {canTickets ? (
            <details className={styles.details}>
              <summary>Add a ticket type</summary>
              <ActionForm
                action={saveTicketType}
                layout="grid"
                submitLabel="Add ticket type"
                fields={ticketFields(event)}
              />
            </details>
          ) : null}
        </Card>

        <Card
          title="Schedule"
          description={`Sessions within the event, in ${zone}. Leave a row blank to remove it.`}
        >
          {canEdit ? (
            <ActionForm
              action={replaceSchedule}
              layout="grid"
              submitLabel="Save schedule"
              fields={[
                hidden("id", event.id),
                hidden("version", String(event.version)),
                hidden("timezone", zone),
                ...scheduleRows.flatMap((item, row): FormField[] => [
                  {
                    name: `s${row}_title`,
                    label: `Session ${row + 1}`,
                    maxLength: 160,
                    defaultValue: item?.title ?? "",
                  },
                  {
                    name: `s${row}_description`,
                    label: "Notes",
                    maxLength: 1000,
                    defaultValue: item?.description ?? "",
                  },
                  {
                    name: `s${row}_startsAt`,
                    label: "Starts",
                    type: "datetime-local",
                    defaultValue: isoToZonedLocal(item?.startsAt, zone),
                  },
                  {
                    name: `s${row}_endsAt`,
                    label: "Ends",
                    type: "datetime-local",
                    defaultValue: isoToZonedLocal(item?.endsAt, zone),
                  },
                ]),
              ]}
            />
          ) : event.schedules.length === 0 ? (
            <p className={styles.muted}>No sessions.</p>
          ) : (
            <ul>
              {event.schedules.map((item) => (
                <li key={item.id}>
                  {item.title}: {formatInZone(item.startsAt, zone)} – {formatInZone(item.endsAt, zone)}
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card
          title="Gallery"
          description="Images from the media library, or YouTube and Vimeo links. Leave a row blank to remove it."
        >
          {event.gallery.length > 0 ? (
            <div className={styles.thumbs}>
              {event.gallery.map((item) => (
                <figure key={item.id} className={styles.thumb}>
                  {item.media ? (
                    // eslint-disable-next-line @next/next/no-img-element -- served by admin-web's own route
                    <img src={previewUrl(item.media.id)} alt={item.media.altText ?? ""} loading="lazy" />
                  ) : (
                    <a href={item.videoUrl ?? "#"} rel="noreferrer noopener" target="_blank">
                      Video: {item.videoUrl}
                    </a>
                  )}
                  {item.caption ? <figcaption className={styles.muted}>{item.caption}</figcaption> : null}
                </figure>
              ))}
            </div>
          ) : null}
          {canEdit ? (
            <ActionForm
              action={replaceGallery}
              layout="grid"
              submitLabel="Save gallery"
              fields={[
                hidden("id", event.id),
                hidden("version", String(event.version)),
                ...galleryRows.flatMap((item, row): FormField[] => [
                  {
                    name: `g${row}_mediaId`,
                    label: `Item ${row + 1}: image`,
                    type: "select",
                    defaultValue: item?.media?.id ?? "",
                    options: [{ value: "", label: "No image" }, ...mediaOptions],
                  },
                  {
                    name: `g${row}_videoUrl`,
                    label: "or video link",
                    type: "url",
                    maxLength: 500,
                    defaultValue: item?.videoUrl ?? "",
                  },
                  {
                    name: `g${row}_caption`,
                    label: "Caption",
                    maxLength: 300,
                    defaultValue: item?.caption ?? "",
                  },
                ]),
              ]}
            />
          ) : event.gallery.length === 0 ? (
            <p className={styles.muted}>No gallery items.</p>
          ) : null}
        </Card>

        <Card
          title="History"
          description="Status changes and every recorded change to this event, newest first."
        >
          {!history.ok ? (
            <ErrorState reference={history.requestId} />
          ) : (
            <div className={styles.stack}>
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <caption className="visually-hidden">Status history</caption>
                  <thead>
                    <tr>
                      <th scope="col">When</th>
                      <th scope="col">Status</th>
                      <th scope="col">Reason</th>
                      <th scope="col">By</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.data.statusHistory.map((row) => (
                      <tr key={row.id}>
                        <td className={styles.muted}>{formatDateTime(row.createdAt)}</td>
                        <td>
                          {row.fromStatus ? `${statusLabel(row.fromStatus)} → ` : ""}
                          {statusLabel(row.toStatus)}
                        </td>
                        <td>{row.reason ?? "—"}</td>
                        <td className={styles.mono}>
                          {row.actorId ? (
                            <Link href={`/access/users/${row.actorId}`}>{row.actorId.slice(0, 8)}</Link>
                          ) : (
                            "—"
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <details className={styles.details}>
                <summary>Audit log ({history.data.audit.length})</summary>
                <div className={styles.tableWrap}>
                  <table className={styles.table}>
                    <thead>
                      <tr>
                        <th scope="col">When</th>
                        <th scope="col">Action</th>
                        <th scope="col">Change</th>
                      </tr>
                    </thead>
                    <tbody>
                      {history.data.audit.map((row) => (
                        <tr key={row.id}>
                          <td className={styles.muted}>{formatDateTime(row.occurredAt)}</td>
                          <td className={styles.mono}>
                            {row.action}
                            {row.reason ? <div className={styles.muted}>{row.reason}</div> : null}
                          </td>
                          <td>
                            <pre className={styles.pre}>{JSON.stringify(row.after ?? null, null, 1)}</pre>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            </div>
          )}
        </Card>
      </div>
    </>
  );
}

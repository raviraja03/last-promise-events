import Link from "next/link";

import { saveCity, saveVenue } from "@/app/actions/catalogue";
import { ActionForm } from "@/components/forms/ActionForm";
import { type FormField, hidden } from "@/components/forms/fields";
import { AccessDeniedState, Badge, Card, EmptyState, ErrorState, PageHeader } from "@/components/ui";
import type { City, Venue } from "@/lib/api/catalogue-types";
import { loadPage, staffApi } from "@/lib/api/staff-admin";
import type { PageMeta } from "@/lib/api/staff-types";
import { hasPermission, requirePermission } from "@/lib/auth/session";

import styles from "../../content.module.css";

export const metadata = { title: "Cities and venues" };

const PATH = "/catalogue/venues";
const ACTIVE_OPTIONS = [
  { value: "true", label: "Active" },
  { value: "false", label: "Inactive (not offered for new events)" },
];

function cityFields(city?: City): FormField[] {
  return [
    ...(city ? [hidden("id", city.id)] : []),
    { name: "name", label: "Name", required: true, maxLength: 120, defaultValue: city?.name },
    { name: "state", label: "State", required: true, maxLength: 120, defaultValue: city?.state },
    {
      name: "timezone",
      label: "Time zone",
      maxLength: 64,
      defaultValue: city?.timezone,
      placeholder: "Asia/Kolkata",
      hint: "IANA name. New events in this city use it unless they set their own.",
    },
    {
      name: "slug",
      label: "Slug",
      maxLength: 80,
      defaultValue: city?.slug,
      hint: "Left blank, it is made from the name.",
    },
    ...(city
      ? [
          {
            name: "isActive",
            label: "Status",
            type: "select" as const,
            options: ACTIVE_OPTIONS,
            defaultValue: String(city.isActive),
          },
        ]
      : []),
  ];
}

function venueFields(cities: readonly City[], venue?: Venue): FormField[] {
  return [
    ...(venue
      ? [hidden("id", venue.id)]
      : [
          {
            name: "cityId",
            label: "City",
            type: "select" as const,
            required: true,
            options: [
              { value: "", label: "Choose a city" },
              ...cities.filter((c) => c.isActive).map((c) => ({ value: c.id, label: c.name })),
            ],
            hint: "A venue's city cannot change later.",
          },
        ]),
    { name: "name", label: "Name", required: true, maxLength: 160, defaultValue: venue?.name },
    {
      name: "addressLine1",
      label: "Address",
      required: true,
      maxLength: 200,
      defaultValue: venue?.addressLine1,
    },
    {
      name: "addressLine2",
      label: "Address line 2",
      maxLength: 200,
      defaultValue: venue?.addressLine2 ?? "",
    },
    { name: "locality", label: "Locality", maxLength: 120, defaultValue: venue?.locality ?? "" },
    {
      name: "pin",
      label: "PIN code",
      required: true,
      inputMode: "numeric",
      maxLength: 6,
      defaultValue: venue?.pin,
    },
    {
      name: "capacity",
      label: "Capacity",
      inputMode: "numeric",
      defaultValue: venue?.capacity == null ? "" : String(venue.capacity),
      hint: "Events at this venue cannot exceed it.",
    },
    {
      name: "latitude",
      label: "Latitude",
      inputMode: "text",
      defaultValue: venue?.latitude == null ? "" : String(venue.latitude),
      hint: "Give both coordinates, or neither.",
    },
    {
      name: "longitude",
      label: "Longitude",
      inputMode: "text",
      defaultValue: venue?.longitude == null ? "" : String(venue.longitude),
    },
    {
      name: "mapUrl",
      label: "Map link",
      type: "url",
      maxLength: 500,
      defaultValue: venue?.mapUrl ?? "",
      hint: "An https:// link.",
    },
    {
      name: "facilities",
      label: "Facilities",
      maxLength: 1000,
      defaultValue: venue?.facilities.join(", "),
      hint: "Comma-separated, e.g. parking, wheelchair access, food court.",
    },
    {
      name: "accessibilityNotes",
      label: "Accessibility notes",
      type: "textarea",
      maxLength: 1000,
      defaultValue: venue?.accessibilityNotes ?? "",
    },
    ...(venue
      ? [
          {
            name: "isActive",
            label: "Status",
            type: "select" as const,
            options: ACTIVE_OPTIONS,
            defaultValue: String(venue.isActive),
          },
        ]
      : []),
  ];
}

export default async function VenuesPage({ searchParams }: PageProps<"/catalogue/venues">) {
  const { session, allowed } = await requirePermission("catalogue.manage", PATH);
  if (!allowed) return <AccessDeniedState permission="catalogue.manage" />;

  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.slice(0, 100) : "";
  const cityId = typeof params.cityId === "string" ? params.cityId : "";
  const page = Math.max(1, Number.parseInt(typeof params.page === "string" ? params.page : "1", 10) || 1);

  const cities = await loadPage<City[]>("/admin/cities", PATH);
  if (cities.kind === "denied") return <AccessDeniedState permission="catalogue.manage" />;
  if (cities.kind === "error") return <ErrorState reference={cities.failure.requestId} />;
  const validCity = cities.data.some((c) => c.id === cityId) ? cityId : "";
  const query = new URLSearchParams({
    page: String(page),
    pageSize: "25",
    ...(q ? { q } : {}),
    ...(validCity ? { cityId: validCity } : {}),
  });
  const venues = await staffApi<Venue[]>(`/admin/venues?${query}`);
  const meta = venues.ok ? (venues.meta as PageMeta | undefined) : undefined;
  const canManage = hasPermission(session, "catalogue.manage");
  const pageLink = (target: number) =>
    `${PATH}?${new URLSearchParams({ ...(q ? { q } : {}), ...(validCity ? { cityId: validCity } : {}), page: String(target) })}`;

  return (
    <>
      <PageHeader
        eyebrow="Catalogue"
        title="Cities and venues"
        description="Cities set the time zone and the staff scope of events; venues give the address, capacity and facilities."
      />
      <div className={styles.columns}>
        <div className={styles.stack}>
          <Card title="Venues">
            <form className={styles.filters} method="get">
              <label>
                Search
                <input name="q" defaultValue={q} placeholder="Name or locality" maxLength={100} />
              </label>
              <label>
                City
                <select name="cityId" defaultValue={validCity}>
                  <option value="">Any</option>
                  {cities.data.map((city) => (
                    <option key={city.id} value={city.id}>
                      {city.name}
                    </option>
                  ))}
                </select>
              </label>
              <button type="submit">Filter</button>
            </form>
            {!venues.ok ? (
              <ErrorState reference={venues.requestId} />
            ) : venues.data.length === 0 ? (
              <EmptyState
                title="No venues"
                description={q || validCity ? "No venue matches." : "Add the first venue."}
              />
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th scope="col">Venue</th>
                      <th scope="col">City</th>
                      <th scope="col">Capacity</th>
                      <th scope="col">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {venues.data.map((venue) => (
                      <tr key={venue.id}>
                        <td>
                          <strong>{venue.name}</strong>
                          <div className={styles.muted}>
                            {[venue.addressLine1, venue.locality, venue.pin].filter(Boolean).join(", ")}
                          </div>
                          {canManage ? (
                            <details className={styles.details}>
                              <summary>Edit</summary>
                              <ActionForm
                                action={saveVenue}
                                submitLabel="Save venue"
                                fields={venueFields(cities.data, venue)}
                              />
                            </details>
                          ) : null}
                        </td>
                        <td>{venue.city.name}</td>
                        <td>{venue.capacity ?? "—"}</td>
                        <td>
                          <Badge tone={venue.isActive ? "success" : "neutral"}>
                            {venue.isActive ? "active" : "inactive"}
                          </Badge>
                        </td>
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
                  Page {meta.page} of {meta.totalPages} ({meta.totalItems} venues)
                </span>
                {page < meta.totalPages ? <Link href={pageLink(page + 1)}>Next</Link> : null}
              </nav>
            ) : null}
          </Card>
          <Card title="Cities">
            {cities.data.length === 0 ? (
              <EmptyState title="No cities" description="Add a city before its venues and events." />
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th scope="col">City</th>
                      <th scope="col">Time zone</th>
                      <th scope="col">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cities.data.map((city) => (
                      <tr key={city.id}>
                        <td>
                          <strong>{city.name}</strong>
                          <div className={styles.muted}>{city.state}</div>
                          {canManage ? (
                            <details className={styles.details}>
                              <summary>Edit</summary>
                              <ActionForm
                                action={saveCity}
                                submitLabel="Save city"
                                fields={cityFields(city)}
                              />
                            </details>
                          ) : null}
                        </td>
                        <td className={styles.mono}>{city.timezone}</td>
                        <td>
                          <Badge tone={city.isActive ? "success" : "neutral"}>
                            {city.isActive ? "active" : "inactive"}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
        {canManage ? (
          <div className={styles.stack}>
            <Card title="Add a venue">
              <ActionForm action={saveVenue} submitLabel="Add venue" fields={venueFields(cities.data)} />
            </Card>
            <Card title="Add a city">
              <ActionForm action={saveCity} submitLabel="Add city" fields={cityFields()} />
            </Card>
          </div>
        ) : null}
      </div>
    </>
  );
}

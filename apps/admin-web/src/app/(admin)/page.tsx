import { Activity, CalendarDays, IndianRupee, Inbox } from "lucide-react";

import { Badge, Card, EmptyState, PageHeader } from "@/components/ui";
import { filterNavigation, navigation } from "@/config/navigation";
import { requireSession } from "@/lib/auth/session";

import styles from "./dashboard.module.css";

export const metadata = { title: "Dashboard" };

const metrics = [
  { label: "Upcoming events", icon: CalendarDays, source: "Events API (Phase 4)" },
  { label: "Bookings today", icon: Activity, source: "Bookings API (Phase 5)" },
  { label: "Revenue this month", icon: IndianRupee, source: "Payments API (Phase 5)" },
  { label: "Open enquiries", icon: Inbox, source: "Enquiries API (Phase 7)" },
];

export default async function DashboardPage() {
  const session = await requireSession();
  const sections = filterNavigation(navigation, session.permissions, { all: session.isSuperAdmin }).filter(
    (group) => group.id !== "dashboard",
  );

  return (
    <>
      <PageHeader
        eyebrow="Overview"
        title={`Welcome, ${session.user.name}`}
        description="Key figures appear here as each module's API is released. Nothing on this page is simulated."
      />

      <section aria-labelledby="metrics-heading">
        <h2 id="metrics-heading" className="visually-hidden">
          Key figures
        </h2>
        <div className={styles.metrics}>
          {metrics.map(({ label, icon: Icon, source }) => (
            <div key={label} className={styles.metric}>
              <p className={styles.metricLabel}>
                <Icon size={16} aria-hidden="true" /> {label}
              </p>
              <p className={styles.metricValue} aria-label="No data yet">
                —
              </p>
              <p className={styles.metricSource}>Source: {source}</p>
            </div>
          ))}
        </div>
      </section>

      <div className={styles.columns}>
        <Card title="Recent activity" description="Audit-backed activity feed.">
          <EmptyState
            title="No activity yet"
            description="Staff actions will be listed here once the audit API is available."
            meta="The audit log is under Staff and Access › Audit log"
          />
        </Card>
        <Card title="Sections" description="Modules you can access, and when each is delivered.">
          <ul className={styles.sectionList}>
            {sections.map((group) => (
              <li key={group.id}>
                <span>{group.label}</span>
                <Badge tone="neutral">Phase {group.phase}</Badge>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}

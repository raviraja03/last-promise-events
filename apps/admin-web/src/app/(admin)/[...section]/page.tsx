import { notFound } from "next/navigation";
import { Construction } from "lucide-react";

import { AccessDeniedState, Badge, Card, EmptyState, PageHeader } from "@/components/ui";
import { findNavItem } from "@/config/navigation";
import { hasPermission, requireSession } from "@/lib/auth/session";

/**
 * One route for every section in the navigation config. Unknown paths are 404s. Each section shows a
 * truthful "not built yet" state until its phase replaces this with a real page (a static route file
 * such as `app/(admin)/events/page.tsx` takes precedence over this catch-all).
 */
export async function generateMetadata({ params }: PageProps<"/[...section]">) {
  const match = findNavItem(`/${(await params).section.join("/")}`);
  return { title: match ? match.item.label : "Not found" };
}

export default async function SectionPage({ params }: PageProps<"/[...section]">) {
  const pathname = `/${(await params).section.join("/")}`;
  const session = await requireSession(pathname);
  const match = findNavItem(pathname);
  if (!match) notFound();

  const { group, item } = match;
  if (!hasPermission(session, item.permission)) {
    return <AccessDeniedState permission={item.permission} />;
  }

  return (
    <>
      <PageHeader
        eyebrow={group.label}
        title={item.label}
        description={item.description}
        actions={<Badge tone="accent">Planned: Phase {group.phase}</Badge>}
      />
      <Card>
        <EmptyState
          icon={<Construction size={22} />}
          title={`${item.label} is not available yet`}
          description={`This section is delivered in Release 1 Phase ${group.phase}, when its API is ready. No placeholder data is shown.`}
          meta={`Permission: ${item.permission}`}
        />
      </Card>
    </>
  );
}

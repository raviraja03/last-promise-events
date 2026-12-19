import Link from "next/link";
import { notFound } from "next/navigation";

import {
  AccessDeniedState,
  Alert,
  Badge,
  Button,
  Card,
  CardGrid,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
} from "@/components/ui";
import { requireSession } from "@/lib/auth/session";

export const metadata = { title: "UI kit" };

/**
 * DEVELOPMENT ONLY: a catalogue of the shared components and states for review. Returns 404 in production.
 * `?demo=error` throws on the server to exercise the admin error boundary.
 */
export default async function UiKitPage({ searchParams }: PageProps<"/ui-kit">) {
  if (process.env.NODE_ENV === "production") notFound();
  await requireSession("/ui-kit");
  if ((await searchParams).demo === "error") {
    throw new Error("UI kit: deliberate error to exercise the error boundary.");
  }

  return (
    <>
      <PageHeader
        eyebrow="Development"
        title="UI kit"
        description="Shared admin components and states. This page does not exist in production builds."
        actions={<Badge tone="warning">Development only</Badge>}
      />
      <CardGrid>
        <Card title="Buttons">
          <div className="ui-kit-row">
            <Button>Primary</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="danger">Danger</Button>
            <Button disabled>Disabled</Button>
          </div>
        </Card>
        <Card title="Badges">
          <div className="ui-kit-row">
            <Badge>Neutral</Badge>
            <Badge tone="accent">Accent</Badge>
            <Badge tone="success">Success</Badge>
            <Badge tone="warning">Warning</Badge>
            <Badge tone="danger">Danger</Badge>
          </div>
        </Card>
      </CardGrid>
      <div className="ui-kit-stack">
        <Alert tone="info" title="Information">
          Neutral guidance for staff.
        </Alert>
        <Alert tone="warning" title="Warning">
          Something needs attention.
        </Alert>
        <Alert tone="danger" title="Error">
          An action failed.
        </Alert>
        <Card title="Empty state">
          <EmptyState title="No records" description="Nothing matches these filters." meta="Example" />
        </Card>
        <Card title="Error state">
          <ErrorState reference="example-digest" />
        </Card>
        <Card title="Access denied state">
          <AccessDeniedState permission="example.read" />
        </Card>
        <Card title="Loading state">
          <LoadingState />
        </Card>
        <Card title="Error boundary">
          <Link href="/ui-kit?demo=error">Trigger a server error</Link>
        </Card>
      </div>
    </>
  );
}

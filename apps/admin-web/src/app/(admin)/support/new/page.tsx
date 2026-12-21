import { createSupportTicket } from "@/app/actions/support";
import { ActionForm } from "@/components/forms/ActionForm";
import type { FormField } from "@/components/forms/fields";
import { AccessDeniedState, Card, PageHeader } from "@/components/ui";
import { options, type StaffOption } from "@/lib/api/crm-types";
import { staffApi } from "@/lib/api/staff-admin";
import {
  CHANNEL_LABELS,
  STAFF_CHANNELS,
  SUPPORT_CATEGORIES,
  SUPPORT_PRIORITIES,
} from "@/lib/api/support-types";
import { hasPermission, requirePermission } from "@/lib/auth/session";

export const metadata = { title: "Record a support request" };

const PATH = "/support/new";

export default async function NewSupportTicketPage() {
  const { session, allowed } = await requirePermission("support.tickets.create", PATH);
  if (!allowed) return <AccessDeniedState permission="support.tickets.create" />;

  const canAssign = hasPermission(session, "support.tickets.manage");
  const staff = canAssign ? await staffApi<StaffOption[]>("/admin/support/assignees") : null;

  const fields: FormField[] = [
    {
      name: "channel",
      label: "Came in by",
      type: "select",
      required: true,
      options: STAFF_CHANNELS.map((value) => ({ value, label: CHANNEL_LABELS[value] ?? value })),
    },
    { name: "name", label: "Customer's name", required: true, maxLength: 160, autoComplete: "off" },
    {
      name: "email",
      label: "E-mail",
      type: "email",
      maxLength: 320,
      autoComplete: "off",
      hint: "Give an e-mail address or a phone number. With an e-mail, the customer gets the ticket number and every reply.",
    },
    { name: "phone", label: "Phone", maxLength: 20, inputMode: "numeric", autoComplete: "off" },
    {
      name: "orderReference",
      label: "Booking reference",
      maxLength: 12,
      placeholder: "LPB-…",
      hint: "Optional: links the ticket to the booking.",
    },
    { name: "subject", label: "Subject", required: true, maxLength: 200 },
    {
      name: "category",
      label: "Category",
      type: "select",
      required: true,
      options: options(SUPPORT_CATEGORIES),
    },
    {
      name: "priority",
      label: "Priority",
      type: "select",
      defaultValue: "NORMAL",
      options: options(SUPPORT_PRIORITIES),
    },
    {
      name: "message",
      label: "What the customer needs",
      type: "textarea",
      rows: 6,
      required: true,
      maxLength: 5000,
      hint: "In the customer's words where possible. Do not write card numbers, passwords or one-time codes.",
    },
    ...(staff?.ok
      ? [
          {
            name: "assigneeId",
            label: "Assign to",
            type: "select",
            options: [
              { value: "", label: "Leave unassigned" },
              ...staff.data.map((person) => ({ value: person.id, label: person.fullName })),
            ],
          } satisfies FormField,
        ]
      : []),
  ];

  return (
    <>
      <PageHeader
        eyebrow="Support"
        title="Record a request"
        description="For a request taken by phone, e-mail or in person. Customers raise their own from the website's contact form or their booking link."
      />
      <Card title="Request">
        <ActionForm action={createSupportTicket} submitLabel="Record request" fields={fields} />
      </Card>
    </>
  );
}

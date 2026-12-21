import Link from "next/link";

import { createDepartment, inviteStaff } from "@/app/actions/access";
import { ActionForm } from "@/components/forms/ActionForm";
import { REASON_FIELD } from "@/components/forms/fields";
import { AccessDeniedState, Badge, Card, EmptyState, ErrorState, PageHeader } from "@/components/ui";
import { loadPage, staffApi } from "@/lib/api/staff-admin";
import {
  type Department,
  formatDateTime,
  type PageMeta,
  type RoleSummary,
  STATUS_TONE,
  type StaffSummary,
} from "@/lib/api/staff-types";
import { hasPermission, requirePermission } from "@/lib/auth/session";

import styles from "../access.module.css";

export const metadata = { title: "Staff users" };

const STATUSES = ["INVITED", "ACTIVE", "SUSPENDED", "DEACTIVATED"] as const;

export default async function StaffUsersPage({ searchParams }: PageProps<"/access/users">) {
  const { session, allowed } = await requirePermission("rbac.users.read", "/access/users");
  if (!allowed) return <AccessDeniedState permission="rbac.users.read" />;

  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.slice(0, 100) : "";
  const status =
    typeof params.status === "string" && (STATUSES as readonly string[]).includes(params.status)
      ? params.status
      : "";
  const page = Math.max(1, Number.parseInt(typeof params.page === "string" ? params.page : "1", 10) || 1);
  const query = new URLSearchParams({
    page: String(page),
    pageSize: "25",
    ...(q ? { q } : {}),
    ...(status ? { status } : {}),
  });

  const list = await loadPage<StaffSummary[]>(`/admin/staff?${query}`, "/access/users");
  if (list.kind === "denied") return <AccessDeniedState permission="rbac.users.read" />;
  if (list.kind === "error") return <ErrorState reference={list.failure.requestId} />;
  const meta = list.meta as PageMeta | undefined;

  const canInvite = hasPermission(session, "rbac.users.invite");
  const canAssign = hasPermission(session, "rbac.roles.assign") && hasPermission(session, "rbac.roles.read");
  const [departments, roles] = await Promise.all([
    staffApi<Department[]>("/admin/departments"),
    canAssign ? staffApi<RoleSummary[]>("/admin/roles") : Promise.resolve(null),
  ]);
  const departmentOptions = [
    { value: "", label: "No department" },
    ...(departments.ok ? departments.data.map((d) => ({ value: d.id, label: d.name })) : []),
  ];
  const roleOptions = [
    { value: "", label: "No role yet" },
    ...(roles?.ok
      ? roles.data
          .filter((role) => role.status === "ACTIVE")
          .map((role) => ({ value: role.id, label: role.name }))
      : []),
  ];
  const pageLink = (target: number) =>
    `/access/users?${new URLSearchParams({ ...(q ? { q } : {}), ...(status ? { status } : {}), page: String(target) })}`;

  return (
    <>
      <PageHeader
        eyebrow="Staff and Access"
        title="Staff users"
        description="Staff accounts, invitations, roles and MFA status. You see the staff in your scope."
      />
      <div className={styles.columns}>
        <Card title="Staff">
          <form className={styles.filters} method="get">
            <label>
              Search
              <input name="q" defaultValue={q} placeholder="Name or email" maxLength={100} />
            </label>
            <label>
              Status
              <select name="status" defaultValue={status}>
                <option value="">Any</option>
                {STATUSES.map((value) => (
                  <option key={value} value={value}>
                    {value.toLowerCase()}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit">Filter</button>
          </form>
          {list.data.length === 0 ? (
            <EmptyState
              title="No staff found"
              description={q || status ? "No one matches these filters." : "Invite the first staff member."}
            />
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">Name</th>
                    <th scope="col">Status</th>
                    <th scope="col">Department</th>
                    <th scope="col">MFA</th>
                    <th scope="col">Last sign-in</th>
                  </tr>
                </thead>
                <tbody>
                  {list.data.map((staff) => (
                    <tr key={staff.id}>
                      <td>
                        <Link href={`/access/users/${staff.id}`}>{staff.fullName}</Link>
                        <div className={styles.muted}>{staff.email}</div>
                        {staff.isSuperAdmin ? <Badge tone="accent">Super Admin</Badge> : null}
                      </td>
                      <td>
                        <Badge tone={STATUS_TONE[staff.status]}>{staff.status.toLowerCase()}</Badge>
                      </td>
                      <td>{staff.department?.name ?? "—"}</td>
                      <td>{staff.mfaEnabled ? "On" : "Off"}</td>
                      <td className={styles.muted}>{formatDateTime(staff.lastLoginAt)}</td>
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
                Page {meta.page} of {meta.totalPages} ({meta.totalItems} staff)
              </span>
              {page < meta.totalPages ? <Link href={pageLink(page + 1)}>Next</Link> : null}
            </nav>
          ) : null}
        </Card>

        <div className={styles.stack}>
          {canInvite ? (
            <Card
              title="Invite a staff member"
              description="Staff accounts are created by invitation only. The link expires after 72 hours."
            >
              <ActionForm
                action={inviteStaff}
                submitLabel="Send invitation"
                pendingLabel="Sending…"
                fields={[
                  { name: "fullName", label: "Full name", required: true, maxLength: 160 },
                  { name: "email", label: "Work email", type: "email", required: true, maxLength: 320 },
                  { name: "departmentId", label: "Department", type: "select", options: departmentOptions },
                  ...(canAssign
                    ? [
                        {
                          name: "roleId",
                          label: "Role",
                          type: "select" as const,
                          options: roleOptions,
                          hint: "You can only give a role whose permissions you hold yourself.",
                        },
                      ]
                    : []),
                  REASON_FIELD,
                ]}
              />
            </Card>
          ) : null}
          {hasPermission(session, "rbac.departments.manage") ? (
            <Card title="Add a department">
              <ActionForm
                action={createDepartment}
                submitLabel="Create department"
                fields={[
                  { name: "name", label: "Name", required: true, maxLength: 120 },
                  {
                    name: "key",
                    label: "Key",
                    required: true,
                    maxLength: 60,
                    hint: "Lower-case letters, digits and underscores, e.g. sales_north.",
                  },
                  REASON_FIELD,
                ]}
              />
            </Card>
          ) : null}
        </div>
      </div>
    </>
  );
}

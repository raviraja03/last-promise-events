import Link from "next/link";

import { createRole } from "@/app/actions/access";
import { ActionForm } from "@/components/forms/ActionForm";
import { REASON_FIELD } from "@/components/forms/fields";
import { AccessDeniedState, Badge, Card, ErrorState, PageHeader } from "@/components/ui";
import { loadPage } from "@/lib/api/staff-admin";
import type { RoleSummary } from "@/lib/api/staff-types";
import { hasPermission, requirePermission } from "@/lib/auth/session";

import styles from "../access.module.css";

export const metadata = { title: "Roles and permissions" };

export default async function RolesPage() {
  const { session, allowed } = await requirePermission("rbac.roles.read", "/access/roles");
  if (!allowed) return <AccessDeniedState permission="rbac.roles.read" />;
  const roles = await loadPage<RoleSummary[]>("/admin/roles", "/access/roles");
  if (roles.kind === "denied") return <AccessDeniedState permission="rbac.roles.read" />;
  if (roles.kind === "error") return <ErrorState reference={roles.failure.requestId} />;

  return (
    <>
      <PageHeader
        eyebrow="Staff and Access"
        title="Roles and permissions"
        description="Role templates and custom roles. Template grants are pending founder approval (D9): until then only Super Admin can act."
      />
      <div className={styles.columns}>
        <Card title="Roles">
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Role</th>
                  <th scope="col">Grants</th>
                  <th scope="col">Staff</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {roles.data.map((role) => (
                  <tr key={role.id}>
                    <td>
                      <Link href={`/access/roles/${role.id}`}>{role.name}</Link>
                      <div className={styles.badges}>
                        {role.isSuperAdmin ? <Badge tone="accent">all permissions</Badge> : null}
                        {role.isSystemTemplate ? <Badge>template</Badge> : <Badge>custom</Badge>}
                      </div>
                    </td>
                    <td>{role.isSuperAdmin ? "—" : role.grantCount}</td>
                    <td>{role.assignedStaffCount}</td>
                    <td>
                      <Badge tone={role.status === "ACTIVE" ? "success" : "neutral"}>
                        {role.status.toLowerCase()}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        {hasPermission(session, "rbac.roles.manage") ? (
          <Card
            title="Create a role"
            description="A new role starts with no permissions; add grants on its page."
          >
            <ActionForm
              action={createRole}
              submitLabel="Create role"
              fields={[
                { name: "name", label: "Name", required: true, maxLength: 120 },
                {
                  name: "key",
                  label: "Key",
                  required: true,
                  maxLength: 60,
                  hint: "Lower-case letters, digits and underscores, e.g. venue_coordinator.",
                },
                { name: "description", label: "Description", type: "textarea", maxLength: 500 },
                REASON_FIELD,
              ]}
            />
          </Card>
        ) : null}
      </div>
    </>
  );
}

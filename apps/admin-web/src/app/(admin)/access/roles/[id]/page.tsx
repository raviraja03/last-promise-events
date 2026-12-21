import { updateRole } from "@/app/actions/access";
import { ActionForm } from "@/components/forms/ActionForm";
import { hidden, REASON_FIELD } from "@/components/forms/fields";
import { AccessDeniedState, Alert, Badge, Card, ErrorState, PageHeader } from "@/components/ui";
import { loadPage, staffApi } from "@/lib/api/staff-admin";
import type { PermissionDefinition, RoleDetail } from "@/lib/api/staff-types";
import { hasPermission, requirePermission } from "@/lib/auth/session";

import styles from "../../access.module.css";
import { GrantEditor } from "./GrantEditor";

export const metadata = { title: "Role" };

export default async function RolePage({ params }: PageProps<"/access/roles/[id]">) {
  const { id } = await params;
  const path = `/access/roles/${id}`;
  const { session, allowed } = await requirePermission("rbac.roles.read", path);
  if (!allowed) return <AccessDeniedState permission="rbac.roles.read" />;
  const role = await loadPage<RoleDetail>(`/admin/roles/${id}`, path);
  if (role.kind === "denied") return <AccessDeniedState permission="rbac.roles.read" />;
  if (role.kind === "error") return <ErrorState reference={role.failure.requestId} />;
  const registry = await staffApi<PermissionDefinition[]>("/admin/permissions");
  const canManage = hasPermission(session, "rbac.roles.manage");
  const data = role.data;

  return (
    <>
      <PageHeader
        eyebrow="Roles and permissions"
        title={data.name}
        description={data.description ?? undefined}
        actions={
          <Badge tone={data.status === "ACTIVE" ? "success" : "neutral"}>{data.status.toLowerCase()}</Badge>
        }
      />
      <div className={styles.columns}>
        <Card title="Grants">
          {data.isSuperAdmin ? (
            <Alert tone="info">
              Super Admin holds every permission by its flag (ADR-007). Its grants cannot be edited.
            </Alert>
          ) : canManage && registry.ok ? (
            <GrantEditor
              roleId={data.id}
              permissions={registry.data}
              granted={data.grants.map((grant) => `${grant.permissionKey}@${grant.scopeType}`)}
            />
          ) : data.grants.length === 0 ? (
            <p className={styles.muted}>No grants: holders of this role can sign in but do nothing.</p>
          ) : (
            <ul>
              {data.grants.map((grant) => (
                <li key={grant.id}>
                  <span className={styles.mono}>{grant.permissionKey}</span> · {grant.scopeType.toLowerCase()}
                </li>
              ))}
            </ul>
          )}
        </Card>
        {canManage && !data.isSuperAdmin ? (
          <Card
            title="Role settings"
            description="Archiving removes the role's access from everyone who holds it."
          >
            <ActionForm
              action={updateRole}
              submitLabel="Save"
              fields={[
                hidden("roleId", data.id),
                { name: "name", label: "Name", defaultValue: data.name, maxLength: 120 },
                {
                  name: "status",
                  label: "Status",
                  type: "select",
                  defaultValue: data.status,
                  options: [
                    { value: "ACTIVE", label: "Active" },
                    { value: "ARCHIVED", label: "Archived" },
                  ],
                },
                REASON_FIELD,
              ]}
            />
          </Card>
        ) : null}
      </div>
    </>
  );
}

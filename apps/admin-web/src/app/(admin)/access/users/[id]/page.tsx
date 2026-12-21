import {
  addOverride,
  addScope,
  assignRole,
  changeStaffStatus,
  resendInvitation,
  resetStaffMfa,
  revokeOverride,
  revokeRole,
  revokeScope,
  revokeStaffSessions,
  updateStaffProfile,
} from "@/app/actions/access";
import { ActionForm } from "@/components/forms/ActionForm";
import { hidden, REASON_FIELD } from "@/components/forms/fields";
import { AccessDeniedState, Alert, Badge, Card, ErrorState, PageHeader } from "@/components/ui";
import { loadPage, staffApi } from "@/lib/api/staff-admin";
import {
  type Department,
  type EffectivePermissions,
  formatDateTime,
  type PermissionDefinition,
  type RoleSummary,
  STATUS_TONE,
  type StaffDetail,
  type StaffSessionRow,
} from "@/lib/api/staff-types";
import { hasPermission, requirePermission } from "@/lib/auth/session";

import styles from "../../access.module.css";

export const metadata = { title: "Staff member" };

const SCOPE_LABEL: Record<string, string> = {
  GLOBAL: "everywhere",
  DEPARTMENT: "own departments",
  CITY: "own cities",
  EVENT: "own events",
  ASSIGNED_LEAD: "assigned leads",
  OWNED_RECORD: "own records",
};

export default async function StaffMemberPage({ params }: PageProps<"/access/users/[id]">) {
  const { id } = await params;
  const path = `/access/users/${id}`;
  const { session, allowed } = await requirePermission("rbac.users.read", path);
  if (!allowed) return <AccessDeniedState permission="rbac.users.read" />;

  const detail = await loadPage<StaffDetail>(`/admin/staff/${id}`, path);
  if (detail.kind === "denied") return <AccessDeniedState permission="rbac.users.read" />;
  if (detail.kind === "error") return <ErrorState reference={detail.failure.requestId} />;
  const staff = detail.data;
  const isSelf = staff.id === session.user.id;
  const may = (permission: string) =>
    !isSelf && hasPermission(session, permission) && (!staff.isSuperAdmin || session.isSuperAdmin);

  const [effective, sessions, departments, roles, registry] = await Promise.all([
    staffApi<EffectivePermissions>(`/admin/staff/${id}/effective-permissions`),
    staffApi<StaffSessionRow[]>(`/admin/staff/${id}/sessions`),
    staffApi<Department[]>("/admin/departments"),
    hasPermission(session, "rbac.roles.read")
      ? staffApi<RoleSummary[]>("/admin/roles")
      : Promise.resolve(null),
    hasPermission(session, "rbac.roles.read")
      ? staffApi<PermissionDefinition[]>("/admin/permissions")
      : Promise.resolve(null),
  ]);
  const departmentOptions = departments.ok
    ? departments.data.map((d) => ({ value: d.id, label: d.name }))
    : [];
  const staffId = hidden("staffId", staff.id);
  const heldRoleIds = new Set(staff.roles.map((entry) => entry.role.id));
  const roleOptions = roles?.ok
    ? roles.data
        .filter(
          (role) =>
            role.status === "ACTIVE" &&
            !heldRoleIds.has(role.id) &&
            (!role.isSuperAdmin || session.isSuperAdmin),
        )
        .map((role) => ({ value: role.id, label: role.name }))
    : [];
  const permissionOptions = registry?.ok
    ? registry.data.map((p) => ({ value: p.key, label: `${p.key} (${p.riskLevel})` }))
    : [];

  return (
    <>
      <PageHeader
        eyebrow="Staff and Access"
        title={staff.fullName}
        description={staff.email}
        actions={
          <span className={styles.badges}>
            <Badge tone={STATUS_TONE[staff.status]}>{staff.status.toLowerCase()}</Badge>
            {staff.isSuperAdmin ? <Badge tone="accent">Super Admin</Badge> : null}
          </span>
        }
      />
      {isSelf ? (
        <Alert tone="info">
          This is your own account. Access changes to yourself are refused (no self-administration); ask
          another administrator.
        </Alert>
      ) : null}
      <div className={styles.columns}>
        <div className={styles.stack}>
          <Card title="Account">
            <dl className={styles.definition}>
              <dt>Department</dt>
              <dd>{staff.department?.name ?? "—"}</dd>
              <dt>Two-step verification</dt>
              <dd>
                {staff.mfaEnabled ? "Set up" : "Not set up"}
                {staff.mfaRequired && !staff.mfaEnabled ? " (required: set up at next sign-in)" : ""}
              </dd>
              <dt>Last sign-in</dt>
              <dd>{formatDateTime(staff.lastLoginAt)}</dd>
              <dt>Created</dt>
              <dd>{formatDateTime(staff.createdAt)}</dd>
            </dl>
          </Card>

          <Card
            title="Roles"
            description="Every role change signs the person out so the new access applies at once."
          >
            {staff.roles.length === 0 ? (
              <p className={styles.muted}>No roles: this account can sign in but do nothing.</p>
            ) : null}
            <table className={styles.table}>
              <tbody>
                {staff.roles.map((entry) => (
                  <tr key={entry.assignmentId}>
                    <td>
                      <strong>{entry.role.name}</strong>
                      <div className={styles.muted}>
                        {entry.reason} · since {formatDateTime(entry.effectiveFrom)}
                        {entry.effectiveTo ? ` · until ${formatDateTime(entry.effectiveTo)}` : ""}
                      </div>
                    </td>
                    <td>
                      {may("rbac.roles.assign") ? (
                        <details className={styles.details}>
                          <summary>Revoke</summary>
                          <ActionForm
                            action={revokeRole}
                            variant="danger"
                            submitLabel="Revoke role"
                            fields={[staffId, hidden("assignmentId", entry.assignmentId), REASON_FIELD]}
                          />
                        </details>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {may("rbac.roles.assign") && roleOptions.length > 0 ? (
              <details className={styles.details}>
                <summary>Assign a role</summary>
                <ActionForm
                  action={assignRole}
                  submitLabel="Assign role"
                  fields={[
                    staffId,
                    {
                      name: "roleId",
                      label: "Role",
                      type: "select",
                      options: roleOptions,
                      hint: "Only roles whose permissions you hold yourself can be given.",
                    },
                    REASON_FIELD,
                  ]}
                />
              </details>
            ) : null}
          </Card>

          <Card
            title="Overrides"
            description="Individual grants or denials on top of the roles. A DENY always wins."
          >
            {staff.overrides.length === 0 ? <p className={styles.muted}>None.</p> : null}
            <table className={styles.table}>
              <tbody>
                {staff.overrides.map((override) => (
                  <tr key={override.id}>
                    <td>
                      <Badge tone={override.effect === "DENY" ? "danger" : "success"}>
                        {override.effect}
                      </Badge>{" "}
                      <span className={styles.mono}>{override.permissionKey}</span> ·{" "}
                      {SCOPE_LABEL[override.scopeType] ?? override.scopeType}
                      <div className={styles.muted}>{override.reason}</div>
                    </td>
                    <td>
                      {may("rbac.overrides.manage") ? (
                        <details className={styles.details}>
                          <summary>Revoke</summary>
                          <ActionForm
                            action={revokeOverride}
                            variant="danger"
                            submitLabel="Revoke override"
                            fields={[staffId, hidden("overrideId", override.id), REASON_FIELD]}
                          />
                        </details>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {may("rbac.overrides.manage") && permissionOptions.length > 0 ? (
              <details className={styles.details}>
                <summary>Add an override</summary>
                <ActionForm
                  action={addOverride}
                  submitLabel="Add override"
                  fields={[
                    staffId,
                    {
                      name: "permissionKey",
                      label: "Permission",
                      type: "select",
                      options: permissionOptions,
                    },
                    {
                      name: "effect",
                      label: "Effect",
                      type: "select",
                      options: [
                        { value: "DENY", label: "Deny" },
                        { value: "ALLOW", label: "Allow" },
                      ],
                    },
                    {
                      name: "scopeType",
                      label: "Scope",
                      type: "select",
                      options: [
                        { value: "GLOBAL", label: "Everywhere" },
                        { value: "DEPARTMENT", label: "Their departments" },
                      ],
                    },
                    REASON_FIELD,
                  ]}
                />
              </details>
            ) : null}
          </Card>

          <Card
            title="Scopes"
            description="Which departments a department-scoped permission covers for this person."
          >
            {staff.scopes.length === 0 ? <p className={styles.muted}>None.</p> : null}
            <table className={styles.table}>
              <tbody>
                {staff.scopes.map((scope) => (
                  <tr key={scope.id}>
                    <td>
                      {scope.scopeType.toLowerCase()}:{" "}
                      {departmentOptions.find((d) => d.value === scope.scopeId)?.label ?? (
                        <span className={styles.mono}>{scope.scopeId}</span>
                      )}
                    </td>
                    <td>
                      {may("rbac.scopes.manage") ? (
                        <details className={styles.details}>
                          <summary>Revoke</summary>
                          <ActionForm
                            action={revokeScope}
                            variant="danger"
                            submitLabel="Revoke scope"
                            fields={[staffId, hidden("scopeRowId", scope.id), REASON_FIELD]}
                          />
                        </details>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {may("rbac.scopes.manage") && departmentOptions.length > 0 ? (
              <details className={styles.details}>
                <summary>Add a department scope</summary>
                <ActionForm
                  action={addScope}
                  submitLabel="Add scope"
                  fields={[
                    staffId,
                    hidden("scopeType", "DEPARTMENT"),
                    { name: "scopeId", label: "Department", type: "select", options: departmentOptions },
                    REASON_FIELD,
                  ]}
                />
              </details>
            ) : null}
          </Card>

          <Card
            title="Effective permissions"
            description="What this person can do right now, and why (permission preview)."
          >
            {effective.ok ? (
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">Permission</th>
                    <th scope="col">Decision</th>
                    <th scope="col">From</th>
                  </tr>
                </thead>
                <tbody>
                  {effective.data.permissions.map((permission) => (
                    <tr key={permission.key}>
                      <td className={styles.mono}>{permission.key}</td>
                      <td>
                        <Badge tone={permission.allowed ? "success" : "neutral"}>
                          {permission.allowed
                            ? "allowed"
                            : permission.reason.toLowerCase().replace(/_/g, " ")}
                        </Badge>
                      </td>
                      <td className={styles.muted}>
                        {permission.reason === "SUPER_ADMIN"
                          ? "Super Admin"
                          : permission.sources
                              .map(
                                (source) =>
                                  `${source.kind === "role" ? source.roleKey : "override"} (${SCOPE_LABEL[source.scopeType] ?? source.scopeType})`,
                              )
                              .join(", ") || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className={styles.muted}>{effective.message}</p>
            )}
          </Card>
        </div>

        <div className={styles.stack}>
          {may("rbac.users.manage") ? (
            <Card title="Status">
              {staff.status === "ACTIVE" || staff.status === "INVITED" ? (
                <details className={styles.details}>
                  <summary>Suspend</summary>
                  <ActionForm
                    action={changeStaffStatus}
                    variant="danger"
                    submitLabel="Suspend account"
                    fields={[staffId, hidden("action", "suspend"), REASON_FIELD]}
                  />
                </details>
              ) : null}
              {staff.status === "SUSPENDED" ? (
                <details className={styles.details}>
                  <summary>Reactivate</summary>
                  <ActionForm
                    action={changeStaffStatus}
                    submitLabel="Reactivate account"
                    fields={[staffId, hidden("action", "reactivate"), REASON_FIELD]}
                  />
                </details>
              ) : null}
              {staff.status !== "DEACTIVATED" ? (
                <details className={styles.details}>
                  <summary>Deactivate permanently</summary>
                  <ActionForm
                    action={changeStaffStatus}
                    variant="danger"
                    submitLabel="Deactivate account"
                    confirmMessage="Deactivation is permanent. Continue?"
                    fields={[staffId, hidden("action", "deactivate"), REASON_FIELD]}
                  />
                </details>
              ) : (
                <p className={styles.muted}>Deactivated accounts cannot be restored.</p>
              )}
            </Card>
          ) : null}

          {may("rbac.users.manage") ? (
            <Card title="Profile">
              <ActionForm
                action={updateStaffProfile}
                submitLabel="Save profile"
                fields={[
                  staffId,
                  { name: "fullName", label: "Full name", defaultValue: staff.fullName, maxLength: 160 },
                  {
                    name: "departmentId",
                    label: "Department",
                    type: "select",
                    defaultValue: staff.department?.id ?? "",
                    options: [{ value: "", label: "No department" }, ...departmentOptions],
                  },
                  REASON_FIELD,
                ]}
              />
            </Card>
          ) : null}

          {staff.status === "INVITED" && may("rbac.users.invite") ? (
            <Card title="Invitation" description="The invitation has not been accepted yet.">
              <ActionForm
                action={resendInvitation}
                submitLabel="Send a new link"
                fields={[staffId, REASON_FIELD]}
              />
            </Card>
          ) : null}

          <Card title="Sessions" description="Where this person is signed in.">
            {sessions.ok ? (
              sessions.data.length === 0 ? (
                <p className={styles.muted}>Not signed in anywhere.</p>
              ) : (
                <ul>
                  {sessions.data.map((row) => (
                    <li key={row.id}>
                      {row.userAgent?.slice(0, 60) ?? "Unknown browser"} · last active{" "}
                      {formatDateTime(row.lastUsedAt)}
                    </li>
                  ))}
                </ul>
              )
            ) : (
              <p className={styles.muted}>{sessions.message}</p>
            )}
            {may("rbac.sessions.revoke") && sessions.ok && sessions.data.length > 0 ? (
              <details className={styles.details}>
                <summary>Sign out everywhere</summary>
                <ActionForm
                  action={revokeStaffSessions}
                  variant="danger"
                  submitLabel="Sign out all sessions"
                  fields={[staffId, REASON_FIELD]}
                />
              </details>
            ) : null}
          </Card>

          {may("rbac.users.mfa_reset") && session.isSuperAdmin && staff.mfaEnabled ? (
            <Card
              title="Reset two-step verification"
              description="For a lost phone. Only a Super Admin can do this; it signs them out and they set up a new authenticator."
            >
              <ActionForm
                action={resetStaffMfa}
                variant="danger"
                submitLabel="Reset MFA"
                confirmMessage="Reset this person's two-step verification?"
                fields={[staffId, REASON_FIELD]}
              />
            </Card>
          ) : null}
        </div>
      </div>
    </>
  );
}

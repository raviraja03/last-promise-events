"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { staffApi } from "@/lib/api/staff-admin";
import { fieldErrorsOf, messageOf } from "@/lib/auth/staff-api";
import { field, type FormState } from "@/lib/forms";

/**
 * Staff and role administration (Phase 4). Each action is a thin call to apps/api, which checks the
 * permission, scope, delegation ceiling, Super Admin and last-Super-Admin rules and writes the audit
 * record. Nothing here grants access by itself; hidden IDs are only identifiers the API re-validates.
 */

type Method = "POST" | "PATCH" | "PUT";

function reasonError(formData: FormData): FormState | null {
  const reason = field(formData, "reason") ?? "";
  if (reason.length < 5 || reason.length > 500) {
    return {
      fieldErrors: { reason: ["Give a reason (5 to 500 characters); it is recorded in the audit log."] },
    };
  }
  return null;
}

async function mutate(
  method: Method,
  path: string,
  body: unknown,
  success: string,
  revalidate: readonly string[],
): Promise<FormState> {
  const result = await staffApi(path, { method, body });
  if (!result.ok) {
    if (result.status === 401) redirect("/login");
    return { message: messageOf(result), tone: "danger", fieldErrors: fieldErrorsOf(result) };
  }
  for (const path of revalidate) revalidatePath(path);
  return { done: true, tone: "success", message: success };
}

const staffPaths = (staffId: string) => ["/access/users", `/access/users/${staffId}`];
const id = (formData: FormData, name: string) => field(formData, name) ?? "";

export async function inviteStaff(_state: FormState, formData: FormData): Promise<FormState> {
  const invalid = reasonError(formData);
  if (invalid) return invalid;
  const roleId = id(formData, "roleId");
  const departmentId = id(formData, "departmentId");
  return mutate(
    "POST",
    "/admin/staff/invitations",
    {
      email: id(formData, "email"),
      fullName: id(formData, "fullName"),
      departmentId: departmentId || null,
      roleIds: roleId ? [roleId] : [],
      reason: id(formData, "reason"),
    },
    "Invitation sent. The link is valid for 72 hours.",
    ["/access/users"],
  );
}

export async function resendInvitation(_state: FormState, formData: FormData): Promise<FormState> {
  const invalid = reasonError(formData);
  if (invalid) return invalid;
  const staffId = id(formData, "staffId");
  return mutate(
    "POST",
    `/admin/staff/${staffId}/invitation/resend`,
    { reason: id(formData, "reason") },
    "A new invitation link was sent; the old one no longer works.",
    staffPaths(staffId),
  );
}

export async function updateStaffProfile(_state: FormState, formData: FormData): Promise<FormState> {
  const invalid = reasonError(formData);
  if (invalid) return invalid;
  const staffId = id(formData, "staffId");
  const departmentId = id(formData, "departmentId");
  return mutate(
    "PATCH",
    `/admin/staff/${staffId}`,
    {
      fullName: id(formData, "fullName") || undefined,
      departmentId: departmentId || null,
      reason: id(formData, "reason"),
    },
    "Profile updated.",
    staffPaths(staffId),
  );
}

export async function changeStaffStatus(_state: FormState, formData: FormData): Promise<FormState> {
  const invalid = reasonError(formData);
  if (invalid) return invalid;
  const staffId = id(formData, "staffId");
  const action = id(formData, "action");
  if (!["suspend", "reactivate", "deactivate"].includes(action))
    return { message: "Unknown action.", tone: "danger" };
  return mutate(
    "POST",
    `/admin/staff/${staffId}/${action}`,
    { reason: id(formData, "reason") },
    `Account ${action === "reactivate" ? "reactivated" : `${action}ed`}.`,
    staffPaths(staffId),
  );
}

export async function assignRole(_state: FormState, formData: FormData): Promise<FormState> {
  const invalid = reasonError(formData);
  if (invalid) return invalid;
  const staffId = id(formData, "staffId");
  return mutate(
    "POST",
    `/admin/staff/${staffId}/roles`,
    { roleId: id(formData, "roleId"), reason: id(formData, "reason") },
    "Role assigned. Their sessions were signed out so the change applies at once.",
    staffPaths(staffId),
  );
}

export async function revokeRole(_state: FormState, formData: FormData): Promise<FormState> {
  const invalid = reasonError(formData);
  if (invalid) return invalid;
  const staffId = id(formData, "staffId");
  return mutate(
    "POST",
    `/admin/staff/${staffId}/roles/${id(formData, "assignmentId")}/revoke`,
    { reason: id(formData, "reason") },
    "Role revoked and sessions signed out.",
    staffPaths(staffId),
  );
}

export async function addOverride(_state: FormState, formData: FormData): Promise<FormState> {
  const invalid = reasonError(formData);
  if (invalid) return invalid;
  const staffId = id(formData, "staffId");
  return mutate(
    "POST",
    `/admin/staff/${staffId}/overrides`,
    {
      permissionKey: id(formData, "permissionKey"),
      scopeType: id(formData, "scopeType"),
      effect: id(formData, "effect"),
      reason: id(formData, "reason"),
    },
    "Override added and sessions signed out.",
    staffPaths(staffId),
  );
}

export async function revokeOverride(_state: FormState, formData: FormData): Promise<FormState> {
  const invalid = reasonError(formData);
  if (invalid) return invalid;
  const staffId = id(formData, "staffId");
  return mutate(
    "POST",
    `/admin/staff/${staffId}/overrides/${id(formData, "overrideId")}/revoke`,
    { reason: id(formData, "reason") },
    "Override revoked.",
    staffPaths(staffId),
  );
}

export async function addScope(_state: FormState, formData: FormData): Promise<FormState> {
  const invalid = reasonError(formData);
  if (invalid) return invalid;
  const staffId = id(formData, "staffId");
  return mutate(
    "POST",
    `/admin/staff/${staffId}/scopes`,
    {
      scopeType: id(formData, "scopeType"),
      scopeId: id(formData, "scopeId"),
      reason: id(formData, "reason"),
    },
    "Scope assigned.",
    staffPaths(staffId),
  );
}

export async function revokeScope(_state: FormState, formData: FormData): Promise<FormState> {
  const invalid = reasonError(formData);
  if (invalid) return invalid;
  const staffId = id(formData, "staffId");
  return mutate(
    "POST",
    `/admin/staff/${staffId}/scopes/${id(formData, "scopeRowId")}/revoke`,
    { reason: id(formData, "reason") },
    "Scope revoked.",
    staffPaths(staffId),
  );
}

export async function revokeStaffSessions(_state: FormState, formData: FormData): Promise<FormState> {
  const invalid = reasonError(formData);
  if (invalid) return invalid;
  const staffId = id(formData, "staffId");
  return mutate(
    "POST",
    `/admin/staff/${staffId}/sessions/revoke`,
    { reason: id(formData, "reason") },
    "Every session of this account was signed out.",
    staffPaths(staffId),
  );
}

export async function resetStaffMfa(_state: FormState, formData: FormData): Promise<FormState> {
  const invalid = reasonError(formData);
  if (invalid) return invalid;
  const staffId = id(formData, "staffId");
  return mutate(
    "POST",
    `/admin/staff/${staffId}/mfa/reset`,
    { reason: id(formData, "reason") },
    "MFA was reset. They set up a new authenticator at their next sign-in.",
    staffPaths(staffId),
  );
}

export async function createDepartment(_state: FormState, formData: FormData): Promise<FormState> {
  const invalid = reasonError(formData);
  if (invalid) return invalid;
  return mutate(
    "POST",
    "/admin/departments",
    { key: id(formData, "key"), name: id(formData, "name"), reason: id(formData, "reason") },
    "Department created.",
    ["/access/users"],
  );
}

export async function createRole(_state: FormState, formData: FormData): Promise<FormState> {
  const invalid = reasonError(formData);
  if (invalid) return invalid;
  const description = id(formData, "description");
  const result = await staffApi<{ id: string }>("/admin/roles", {
    method: "POST",
    body: {
      key: id(formData, "key"),
      name: id(formData, "name"),
      description: description || undefined,
      reason: id(formData, "reason"),
    },
  });
  if (!result.ok) {
    if (result.status === 401) redirect("/login");
    return { message: messageOf(result), tone: "danger", fieldErrors: fieldErrorsOf(result) };
  }
  revalidatePath("/access/roles");
  redirect(`/access/roles/${result.data.id}`);
}

export async function updateRole(_state: FormState, formData: FormData): Promise<FormState> {
  const invalid = reasonError(formData);
  if (invalid) return invalid;
  const roleId = id(formData, "roleId");
  const status = id(formData, "status");
  return mutate(
    "PATCH",
    `/admin/roles/${roleId}`,
    { name: id(formData, "name") || undefined, status: status || undefined, reason: id(formData, "reason") },
    "Role updated.",
    ["/access/roles", `/access/roles/${roleId}`],
  );
}

/** Replaces a role's grants with the ticked `permission@SCOPE` boxes. Holders' sessions are signed out. */
export async function replaceRoleGrants(_state: FormState, formData: FormData): Promise<FormState> {
  const invalid = reasonError(formData);
  if (invalid) return invalid;
  const roleId = id(formData, "roleId");
  const grants = formData
    .getAll("grant")
    .filter((value): value is string => typeof value === "string" && /^[a-z0-9_.]+@[A-Z_]+$/.test(value))
    .map((value) => {
      const [permissionKey, scopeType] = value.split("@");
      return { permissionKey, scopeType };
    });
  return mutate(
    "PUT",
    `/admin/roles/${roleId}/grants`,
    { grants, reason: id(formData, "reason") },
    "Grants saved. Everyone holding this role was signed out so the change applies at once.",
    ["/access/roles", `/access/roles/${roleId}`],
  );
}

export async function revokeOwnSession(_state: FormState, formData: FormData): Promise<FormState> {
  return mutate("POST", `/admin/me/sessions/${id(formData, "sessionId")}/revoke`, {}, "Session signed out.", [
    "/account/security",
  ]);
}

export async function revokeOtherOwnSessions(): Promise<FormState> {
  return mutate("POST", "/admin/me/sessions/revoke-others", {}, "Every other session was signed out.", [
    "/account/security",
  ]);
}

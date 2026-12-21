import { type PrismaClient } from "../infrastructure/prisma/index.js";
import { hashPassword } from "../infrastructure/security/index.js";
import { passwordSchema } from "../modules/auth/index.js";
import { syncRbacRegistry } from "../modules/rbac/index.js";
import { normaliseEmail } from "../modules/users/index.js";

export interface FirstSuperAdminInput {
  readonly email: string;
  readonly fullName: string;
  readonly password: string;
}

export class BootstrapRefused extends Error {}

/**
 * ADR-006 §8: creates the first Super Admin. Refused when an active account already holds Super Admin,
 * so it cannot be used to add a second one (that is done in admin-web, audited). The account must enrol
 * MFA at its first sign-in (Super Admin always requires it). Serialised by an advisory lock.
 */
export async function createFirstSuperAdmin(prisma: PrismaClient, input: FirstSuperAdminInput) {
  const email = normaliseEmail(input.email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new BootstrapRefused("Enter a valid e-mail address.");
  const fullName = input.fullName.trim();
  if (fullName.length < 2 || fullName.length > 160)
    throw new BootstrapRefused("Enter a full name (2 to 160 characters).");
  const password = passwordSchema.safeParse(input.password);
  if (!password.success)
    throw new BootstrapRefused(password.error.issues[0]?.message ?? "Password rejected.");
  if (input.password.toLowerCase() === email || input.password.toLowerCase() === email.split("@")[0]) {
    throw new BootstrapRefused("The password must not be the e-mail address.");
  }
  const passwordHash = await hashPassword(input.password);

  await syncRbacRegistry(prisma);
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('lp:first-super-admin'))`;
    const role = await tx.rbacRole.findUnique({ where: { key: "super_admin" } });
    if (!role?.isSuperAdmin)
      throw new BootstrapRefused("The super_admin role template is missing; run seed:rbac.");
    const holders = await tx.staffRoleAssignment.count({
      where: {
        roleId: role.id,
        revokedAt: null,
        OR: [{ effectiveTo: null }, { effectiveTo: { gt: new Date() } }],
        staff: { status: "ACTIVE" },
      },
    });
    if (holders > 0) {
      throw new BootstrapRefused(
        "An active Super Admin already exists. Add further Super Admins from admin-web.",
      );
    }
    if (await tx.staffAccount.findUnique({ where: { email } })) {
      throw new BootstrapRefused("A staff account with this e-mail already exists.");
    }
    const now = new Date();
    const account = await tx.staffAccount.create({
      data: { email, fullName, status: "ACTIVE", statusChangedAt: now, passwordHash, passwordChangedAt: now },
    });
    await tx.staffRoleAssignment.create({
      data: {
        staffId: account.id,
        roleId: role.id,
        reason: "Bootstrap: first Super Admin (seed:super-admin CLI)",
      },
    });
    await tx.adminAuditLog.create({
      data: {
        actorStaffId: null,
        actorRoleKeys: [],
        action: "staff.super_admin_bootstrapped",
        targetType: "staff",
        targetId: account.id,
        reason: "seed:super-admin CLI",
        outcome: "SUCCESS",
        after: { email, fullName, role: "super_admin" },
      },
    });
    return { id: account.id, email };
  });
}

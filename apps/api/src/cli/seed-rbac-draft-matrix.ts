// `npm run seed:rbac-draft-matrix -w api` (after build).
// Without --apply: prints what would change. With --apply: requires --approved-by="<name>" and
// --decision="<decision-log reference>", writes the grants to the role templates, revokes the sessions of
// every holder of a changed role (ADR-006 §7) and audits each change. Never touches super_admin.
import { PERMISSIONS } from "../modules/rbac/index.js";
import { argValue, hasFlag, openCliDatabase, runCli } from "./cli-support.js";
import { DRAFT_MATRIX_STATUS, DRAFT_ROLE_MATRIX } from "./rbac-draft-matrix.js";

await runCli(async () => {
  const apply = hasFlag("apply");
  const approvedBy = argValue("approved-by");
  const decision = argValue("decision");
  if (apply && (!approvedBy || !decision)) {
    throw new Error(
      '--apply needs --approved-by="<name>" and --decision="<decision-log reference>". Nothing was changed.',
    );
  }
  const known = new Map(PERMISSIONS.map((permission) => [permission.key, permission]));
  for (const [roleKey, grants] of Object.entries(DRAFT_ROLE_MATRIX)) {
    for (const grant of grants) {
      const definition = known.get(grant.permissionKey);
      if (!definition || !(definition.scopes as readonly string[]).includes(grant.scopeType)) {
        throw new Error(
          `${roleKey}: ${grant.permissionKey} at ${grant.scopeType} is not a registered permission scope.`,
        );
      }
    }
  }

  const prisma = openCliDatabase();
  try {
    process.stdout.write(
      `${DRAFT_MATRIX_STATUS}\n${apply ? "Applying" : "Dry run (add --apply to write)"}:\n`,
    );
    await prisma.$transaction(async (tx) => {
      for (const [roleKey, grants] of Object.entries(DRAFT_ROLE_MATRIX)) {
        const role = await tx.rbacRole.findUnique({
          where: { key: roleKey },
          include: { grants: { include: { permission: true } } },
        });
        if (!role) throw new Error(`Role ${roleKey} is missing; run seed:rbac first.`);
        if (role.isSuperAdmin) throw new Error("The draft matrix must not include super_admin.");
        const id = (key: string, scope: string) => `${key}@${scope}`;
        const current = new Set(role.grants.map((grant) => id(grant.permission.key, grant.scopeType)));
        const wanted = new Set(grants.map((grant) => id(grant.permissionKey, grant.scopeType)));
        const added = [...wanted].filter((grant) => !current.has(grant));
        const removed = [...current].filter((grant) => !wanted.has(grant));
        process.stdout.write(
          `  ${roleKey}: +${added.length} -${removed.length}${added.length + removed.length ? ` (${[...added.map((g) => `+${g}`), ...removed.map((g) => `-${g}`)].join(", ")})` : ""}\n`,
        );
        if (!apply || (added.length === 0 && removed.length === 0)) continue;

        await tx.rbacRolePermission.deleteMany({ where: { roleId: role.id } });
        for (const grant of grants) {
          const permission = await tx.rbacPermission.findUniqueOrThrow({
            where: { key: grant.permissionKey },
          });
          await tx.rbacRolePermission.create({
            data: { roleId: role.id, permissionId: permission.id, scopeType: grant.scopeType },
          });
        }
        const holders = await tx.staffRoleAssignment.findMany({
          where: { roleId: role.id, revokedAt: null },
          select: { staffId: true },
        });
        const staffIds = [...new Set(holders.map((holder) => holder.staffId))];
        await tx.staffSession.updateMany({
          where: { staffId: { in: staffIds }, revokedAt: null },
          data: { revokedAt: new Date(), revokeReason: "ROLE_GRANTS_CHANGED" },
        });
        await tx.staffAccount.updateMany({
          where: { id: { in: staffIds } },
          data: { permissionsVersion: { increment: 1 } },
        });
        await tx.adminAuditLog.create({
          data: {
            actorStaffId: null,
            actorRoleKeys: [],
            action: "role.grants_replaced",
            targetType: "role",
            targetId: role.id,
            permissionKey: "rbac.roles.manage",
            reason: `seed:rbac-draft-matrix approved by ${approvedBy} (${decision})`.slice(0, 500),
            outcome: "SUCCESS",
            before: { grants: [...current] },
            after: { grants: [...wanted] },
          },
        });
      }
    });
    process.stdout.write(apply ? "Done.\n" : "Nothing was changed.\n");
  } finally {
    await prisma.$disconnect();
  }
});

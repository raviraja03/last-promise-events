import type { PrismaClient } from "../../infrastructure/prisma/index.js";
import { PERMISSIONS } from "./permission-registry.js";
import { ROLE_TEMPLATES } from "./role-templates.js";

export interface SyncSummary {
  readonly permissionsUpserted: number;
  readonly permissionsDeprecated: number;
  readonly rolesCreated: number;
}

/**
 * Idempotent `seed:rbac`: syncs the code registry to `permissions` (keys absent from the code are
 * deprecated, never deleted) and creates any missing role template. Existing roles are never changed,
 * so an administrator's edits survive. No grants are seeded (D9).
 */
/**
 * One upsert per registry key, one round trip each: the default 5 s interactive-transaction limit is too
 * tight once the registry grows and the database is remote or busy. Seeding is rare and idempotent.
 */
const SYNC_TRANSACTION = { maxWait: 10_000, timeout: 60_000 } as const;

export async function syncRbacRegistry(prisma: PrismaClient): Promise<SyncSummary> {
  return prisma.$transaction(async (tx) => {
    const now = new Date();
    for (const permission of PERMISSIONS) {
      const data = {
        module: permission.module,
        resource: permission.resource,
        action: permission.action,
        riskLevel: permission.riskLevel,
        description: permission.description,
        deprecatedAt: null,
      };
      await tx.rbacPermission.upsert({
        where: { key: permission.key },
        create: { key: permission.key, ...data },
        update: data,
      });
    }
    const deprecated = await tx.rbacPermission.updateMany({
      where: { key: { notIn: PERMISSIONS.map((permission) => permission.key) }, deprecatedAt: null },
      data: { deprecatedAt: now },
    });
    let rolesCreated = 0;
    for (const template of ROLE_TEMPLATES) {
      const existing = await tx.rbacRole.findUnique({ where: { key: template.key } });
      if (existing) continue;
      await tx.rbacRole.create({
        data: {
          key: template.key,
          name: template.name,
          description: template.description,
          isSystemTemplate: true,
          isSuperAdmin: template.isSuperAdmin,
        },
      });
      rolesCreated += 1;
    }
    return { permissionsUpserted: PERMISSIONS.length, permissionsDeprecated: deprecated.count, rolesCreated };
  }, SYNC_TRANSACTION);
}

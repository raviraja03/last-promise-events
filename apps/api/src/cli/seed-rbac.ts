// `npm run seed:rbac -w api` (after build): syncs the permission registry and role templates. Idempotent.
import { syncRbacRegistry } from "../modules/rbac/index.js";
import { openCliDatabase, runCli } from "./cli-support.js";

await runCli(async () => {
  const prisma = openCliDatabase();
  try {
    const summary = await syncRbacRegistry(prisma);
    process.stdout.write(
      `RBAC registry synced: ${summary.permissionsUpserted} permissions, ${summary.permissionsDeprecated} deprecated, ${summary.rolesCreated} role templates created. No grants were changed.\n`,
    );
  } finally {
    await prisma.$disconnect();
  }
});

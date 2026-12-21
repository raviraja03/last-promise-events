import { readdirSync, readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";

// Compiled to dist-test/test/support/, so the repository root is five levels up.
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..", "..");
export const MIGRATIONS_DIR = join(repoRoot, "prisma", "migrations");

export interface TestDatabase {
  readonly url: string;
  stop(): Promise<void>;
}

/**
 * An in-memory PostgreSQL (PGlite, WASM) with every migration in prisma/migrations applied, served over
 * the wire protocol so the API uses its real pg driver. Never touches a shared database.
 * PGlite runs one session: use DATABASE_POOL_MAX=1. Concurrency (FOR UPDATE races) needs real
 * PostgreSQL and is covered in CI later (RISK register).
 */
export async function startTestDatabase(): Promise<TestDatabase> {
  const db = await PGlite.create();
  const folders = readdirSync(MIGRATIONS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && /^\d/.test(entry.name))
    .map((entry) => entry.name)
    .sort();
  for (const folder of folders)
    await db.exec(readFileSync(join(MIGRATIONS_DIR, folder, "migration.sql"), "utf8"));

  const server = new PGLiteSocketServer({ db, host: "127.0.0.1", port: 0, maxConnections: 10 });
  await server.start();
  const address = (
    server as unknown as { server?: { address(): AddressInfo | string | null } }
  ).server?.address();
  const port =
    address && typeof address === "object" ? address.port : (server as unknown as { port: number }).port;
  return {
    url: `postgresql://postgres@127.0.0.1:${port}/postgres`,
    async stop() {
      await server.stop();
      await db.close();
    },
  };
}

import { randomBytes } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import pg from "pg";

// Compiled to dist-test/test/support/, so the repository root is five levels up.
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..", "..");
export const MIGRATIONS_DIR = join(repoRoot, "prisma", "migrations");

export interface TestDatabase {
  readonly url: string;
  /** DATABASE_POOL_MAX for the API under test: 1 on PGlite (one session), 10 on real PostgreSQL. */
  readonly poolMax: string;
  /** True when the database is a real PostgreSQL server, where parallel requests really race. */
  readonly real: boolean;
  stop(): Promise<void>;
}

/**
 * Set TEST_POSTGRES_URL to a PostgreSQL server where the user may CREATE DATABASE (a disposable local
 * server, never a shared or production one) to run the suites on real PostgreSQL (D29). Each suite gets
 * its own new database, which is dropped when it stops. Unset, the suites use PGlite.
 */
const REAL_POSTGRES_URL = process.env.TEST_POSTGRES_URL?.trim() || undefined;

function migrationFolders(): string[] {
  return readdirSync(MIGRATIONS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && /^\d/.test(entry.name))
    .map((entry) => entry.name)
    .sort();
}

async function startRealDatabase(serverUrl: string): Promise<TestDatabase> {
  const name = `lpe_test_${randomBytes(6).toString("hex")}`;
  const admin = new pg.Client({ connectionString: serverUrl });
  await admin.connect();
  try {
    await admin.query(`CREATE DATABASE ${name}`);
  } finally {
    await admin.end();
  }
  const url = new URL(serverUrl);
  url.pathname = `/${name}`;
  const client = new pg.Client({ connectionString: url.toString() });
  await client.connect();
  try {
    for (const folder of migrationFolders())
      await client.query(readFileSync(join(MIGRATIONS_DIR, folder, "migration.sql"), "utf8"));
  } finally {
    await client.end();
  }
  return {
    url: url.toString(),
    poolMax: "10",
    real: true,
    async stop() {
      const cleanup = new pg.Client({ connectionString: serverUrl });
      await cleanup.connect();
      try {
        await cleanup.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
      } finally {
        await cleanup.end();
      }
    },
  };
}

/**
 * An in-memory PostgreSQL (PGlite, WASM) with every migration in prisma/migrations applied, served over
 * the wire protocol so the API uses its real pg driver. Never touches a shared database.
 * PGlite runs one session, so parallel requests are serialised there; with TEST_POSTGRES_URL set the
 * same suites run on real PostgreSQL with a pool of 10, where they race for real (D29).
 */
export async function startTestDatabase(): Promise<TestDatabase> {
  if (REAL_POSTGRES_URL) return startRealDatabase(REAL_POSTGRES_URL);
  const db = await PGlite.create();
  for (const folder of migrationFolders())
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
    poolMax: "1",
    real: false,
    async stop() {
      await server.stop();
      await db.close();
    },
  };
}

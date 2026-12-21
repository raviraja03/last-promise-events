import { Inject, Injectable, Logger, type OnApplicationShutdown } from "@nestjs/common";
import { PrismaPg } from "@prisma/adapter-pg";

import { APP_CONFIG, type AppConfig } from "../../config/index.js";
import { type Prisma, PrismaClient } from "../../generated/prisma/client.js";

/** A Prisma interactive-transaction client. Exported services accept it so one transaction can span modules. */
export type PrismaTx = Prisma.TransactionClient;

/** A client on the pg driver adapter. Used by PrismaService and by the one-off CLIs (src/cli). */
export function createPrismaClient(options: {
  url: string;
  connectionTimeoutMs?: number;
  poolMax?: number;
}): PrismaClient {
  return new PrismaClient({
    adapter: new PrismaPg({
      connectionString: options.url,
      connectionTimeoutMillis: options.connectionTimeoutMs ?? 5_000,
      max: options.poolMax ?? 2,
    }),
  });
}

export type DatabaseCheck =
  | { readonly status: "up"; readonly latencyMs: number }
  | { readonly status: "down"; readonly reason: "not_configured" | "timeout" | "error" };

/**
 * The API's single Prisma client (ADR-005), generated read-only from the shared root schema.
 *
 * - Connects lazily on the first query, so the process starts (and /health/live answers) even when the
 *   database is down; /health/ready reports it instead.
 * - Never migrates. Schema changes are additive files in the root prisma/ folder (D22), reviewed by the
 *   website owner before merge.
 * - Domain modules do not inject this directly in later phases; each module wraps its own tables in a
 *   repository (ADR-004: modules never read each other's tables).
 */
@Injectable()
export class PrismaService implements OnApplicationShutdown {
  private readonly logger = new Logger(PrismaService.name);
  private readonly config: AppConfig;
  private readonly prisma: PrismaClient | null;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.config = config;
    const url = config.database.url;
    this.prisma = url
      ? createPrismaClient({
          url,
          connectionTimeoutMs: config.database.readyTimeoutMs,
          poolMax: config.database.poolMax,
        })
      : null;
  }

  get isConfigured(): boolean {
    return this.prisma !== null;
  }

  /** The client. Throws if DATABASE_URL is unset (development without a database). */
  get client(): PrismaClient {
    if (!this.prisma) throw new Error("DATABASE_URL is not configured");
    return this.prisma;
  }

  /** `SELECT 1` bounded by DATABASE_READY_TIMEOUT_MS. Never throws. */
  async check(): Promise<DatabaseCheck> {
    if (!this.prisma) return { status: "down", reason: "not_configured" };
    const started = performance.now();
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<"timeout">((resolve) => {
      timer = setTimeout(() => resolve("timeout"), this.config.database.readyTimeoutMs);
    });
    try {
      const outcome = await Promise.race([
        this.prisma.$queryRaw`SELECT 1`.then(() => "ok" as const),
        timeout,
      ]);
      if (outcome === "timeout") return { status: "down", reason: "timeout" };
      return { status: "up", latencyMs: Math.round(performance.now() - started) };
    } catch (error) {
      this.logger.warn({ err: error }, "database readiness check failed");
      return { status: "down", reason: "error" };
    } finally {
      clearTimeout(timer);
    }
  }

  async onApplicationShutdown(): Promise<void> {
    if (this.prisma) await this.prisma.$disconnect();
  }
}

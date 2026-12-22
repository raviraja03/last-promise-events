import { Inject, Injectable, Logger, type OnApplicationShutdown } from "@nestjs/common";

import { APP_CONFIG, type AppConfig } from "../../config/index.js";
import { PrismaService } from "../../infrastructure/prisma/index.js";
import { OBJECT_STORAGE, type ObjectStorage } from "../../infrastructure/storage/index.js";

export type DependencyCheck =
  { status: "up"; latencyMs: number } | { status: "down"; reason: "not_configured" | "timeout" | "error" };

export interface ReadinessReport {
  ready: boolean;
  checks: {
    database: DependencyCheck;
    /** Only when REDIS_URL is set. */
    redis?: DependencyCheck;
    storage: DependencyCheck;
  };
}

interface RedisPing {
  ping(): Promise<string>;
  quit(): Promise<unknown>;
}

/**
 * Readiness of everything a process needs (D30): PostgreSQL, Redis (when the queue uses it) and object
 * storage. Shared by the API's /health/ready and the worker's own health listener. Every probe is
 * bounded by DATABASE_READY_TIMEOUT_MS and logs failures without connection strings or keys.
 */
@Injectable()
export class DependencyProbes implements OnApplicationShutdown {
  private readonly logger = new Logger(DependencyProbes.name);
  private readonly config: AppConfig;
  private readonly prisma: PrismaService;
  private readonly storage: ObjectStorage;
  private redis: Promise<RedisPing> | null = null;

  constructor(
    @Inject(APP_CONFIG) config: AppConfig,
    prisma: PrismaService,
    @Inject(OBJECT_STORAGE) storage: ObjectStorage,
  ) {
    this.config = config;
    this.prisma = prisma;
    this.storage = storage;
  }

  async readiness(): Promise<ReadinessReport> {
    const [database, redis, storage] = await Promise.all([
      this.prisma.check(),
      this.config.notifications.redisUrl ? this.timed("redis", () => this.pingRedis()) : undefined,
      this.timed("storage", () => this.storage.check()),
    ]);
    const checks: ReadinessReport["checks"] = { database, storage, ...(redis ? { redis } : {}) };
    return { ready: Object.values(checks).every((check) => check.status === "up"), checks };
  }

  private async pingRedis(): Promise<void> {
    if (!this.redis) {
      const url = this.config.notifications.redisUrl as string;
      this.redis = import("ioredis").then(({ Redis }) => {
        const client = new Redis(url, {
          lazyConnect: true,
          maxRetriesPerRequest: 1,
          enableOfflineQueue: false,
        });
        client.on("error", () => undefined); // reported through the probe result
        return client.connect().then(() => client as unknown as RedisPing);
      });
      this.redis.catch(() => (this.redis = null));
    }
    const client = await this.redis;
    await client.ping();
  }

  private async timed(name: string, probe: () => Promise<void>): Promise<DependencyCheck> {
    const started = performance.now();
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<"timeout">((resolve) => {
      timer = setTimeout(() => resolve("timeout"), this.config.database.readyTimeoutMs);
    });
    try {
      const outcome = await Promise.race([probe().then(() => "ok" as const), timeout]);
      if (outcome === "timeout") return { status: "down", reason: "timeout" };
      return { status: "up", latencyMs: Math.round(performance.now() - started) };
    } catch (error) {
      this.logger.warn({ dependency: name, code: errorCode(error) }, "readiness check failed");
      return { status: "down", reason: "error" };
    } finally {
      clearTimeout(timer);
    }
  }

  async onApplicationShutdown(): Promise<void> {
    const pending = this.redis;
    this.redis = null;
    if (pending) await pending.then((client) => client.quit()).catch(() => undefined);
  }
}

/** A name or code only: SDK errors can carry request URLs and headers. */
function errorCode(error: unknown): string | undefined {
  const candidate = error as { code?: unknown; name?: unknown } | null;
  if (typeof candidate?.code === "string") return candidate.code;
  return typeof candidate?.name === "string" ? candidate.name : undefined;
}

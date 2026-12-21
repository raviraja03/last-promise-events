import { Logger } from "@nestjs/common";

/**
 * How due messages reach the processor (D27). The database decides what is due and records every
 * attempt; the queue only carries "process message X now". Processing is idempotent (a conditional
 * claim), so a job delivered twice does nothing the second time.
 */
export interface DeliveryQueue {
  readonly name: "poller" | "bullmq";
  start(process: (messageId: string) => Promise<void>): Promise<void>;
  /** Hands due messages to the queue (`attempt` makes each retry a distinct job). */
  dispatch(due: readonly { id: string; attempt: number }[]): Promise<void>;
  close(): Promise<void>;
}

/** No Redis: the poll loop processes due messages in this process, one at a time. */
export class InProcessQueue implements DeliveryQueue {
  readonly name = "poller" as const;
  private process: ((messageId: string) => Promise<void>) | null = null;

  async start(process: (messageId: string) => Promise<void>): Promise<void> {
    this.process = process;
  }

  async dispatch(due: readonly { id: string; attempt: number }[]): Promise<void> {
    if (!this.process) return;
    for (const { id } of due) await this.process(id);
  }

  async close(): Promise<void> {
    this.process = null;
  }
}

/** The part of BullMQ's Queue this driver uses (lets tests supply a stand-in). */
export interface QueueLike {
  add(name: string, data: { messageId: string }, options: Record<string, unknown>): Promise<unknown>;
  close(): Promise<void>;
}
export interface WorkerLike {
  close(): Promise<void>;
}

export const QUEUE_NAME = "lp-notifications";
export const JOB_NAME = "deliver";

/** BullMQ job options: one try per job (retries are scheduled by the database), bounded history. */
export function jobOptions(id: string, attempt: number): Record<string, unknown> {
  return {
    jobId: `${id}-${attempt}`,
    attempts: 1,
    removeOnComplete: { count: 1_000 },
    removeOnFail: { count: 5_000 },
  };
}

/**
 * Redis available: due messages become BullMQ jobs, processed by a BullMQ worker (any API instance).
 * The library is loaded only when REDIS_URL is set.
 */
export class BullmqQueue implements DeliveryQueue {
  readonly name = "bullmq" as const;
  private readonly logger = new Logger(BullmqQueue.name);
  private readonly redisUrl: string;
  private queue: QueueLike | null;
  private worker: WorkerLike | null = null;
  private connections: { quit(): Promise<unknown> }[] = [];

  constructor(redisUrl: string, queue: QueueLike | null = null) {
    this.redisUrl = redisUrl;
    this.queue = queue;
  }

  async start(process: (messageId: string) => Promise<void>): Promise<void> {
    if (this.queue) return; // a supplied queue (tests): no worker
    const [{ Queue, Worker }, { Redis }] = await Promise.all([import("bullmq"), import("ioredis")]);
    const connection = () => {
      const client = new Redis(this.redisUrl, { maxRetriesPerRequest: null, lazyConnect: false });
      client.on("error", (error: Error) =>
        this.logger.warn({ code: (error as { code?: string }).code }, "redis error"),
      );
      this.connections.push(client);
      return client;
    };
    this.queue = new Queue(QUEUE_NAME, { connection: connection() }) as unknown as QueueLike;
    this.worker = new Worker(
      QUEUE_NAME,
      async (job: { data: { messageId: string } }) => process(job.data.messageId),
      { connection: connection(), concurrency: 5 },
    ) as unknown as WorkerLike;
    this.logger.log("notification jobs go through BullMQ");
  }

  async dispatch(due: readonly { id: string; attempt: number }[]): Promise<void> {
    if (!this.queue) return;
    for (const { id, attempt } of due) {
      await this.queue.add(JOB_NAME, { messageId: id }, jobOptions(id, attempt));
    }
  }

  async close(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
    await Promise.all(this.connections.map((client) => client.quit().catch(() => undefined)));
    this.connections = [];
  }
}

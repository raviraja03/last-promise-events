import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";

import { APP_CONFIG, type AppConfig } from "../../config/index.js";
import { type Prisma, PrismaService } from "../../infrastructure/prisma/index.js";
import { SecurityService } from "../../infrastructure/security/index.js";
import { ChannelProviders, DeliveryError } from "./channel-providers.js";
import { BullmqQueue, type DeliveryQueue, InProcessQueue } from "./delivery-queue.js";
import type { Channel } from "./notification-catalog.js";
import { type AttachmentSpec, NotificationAttachments } from "./notification-attachments.js";
import { TemplateStore } from "./template-store.js";
import { render, retryDelaySeconds } from "./template-render.js";

type MessageRow = Prisma.NotificationMessageGetPayload<object>;

const LEASE_MS = 120_000;
const BATCH = 50;

/** Sends per channel per rolling minute, in this process (provider protection). */
class ChannelLimiter {
  private readonly stamps = new Map<Channel, number[]>();
  private readonly perMinute: number;

  constructor(perMinute: number) {
    this.perMinute = perMinute;
  }

  /** Milliseconds until a send is allowed (0 = now). */
  wait(channel: Channel, now: number): number {
    const recent = (this.stamps.get(channel) ?? []).filter((stamp) => stamp > now - 60_000);
    this.stamps.set(channel, recent);
    return recent.length < this.perMinute ? 0 : (recent[0] as number) + 60_000 - now;
  }

  record(channel: Channel, now: number): void {
    this.stamps.set(channel, [...(this.stamps.get(channel) ?? []), now]);
  }
}

/**
 * Delivers queued notifications (D27). Claims a message with a lease (a conditional update, so two
 * workers never send the same attempt), renders it, sends it through the channel's provider, and records
 * the attempt. Temporary failures are retried with exponential backoff up to the message's attempt limit;
 * permanent ones fail at once. Secret variables are wiped when a message reaches a final state.
 */
@Injectable()
export class NotificationDispatcher implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificationDispatcher.name);
  private readonly config: AppConfig;
  private readonly prisma: PrismaService;
  private readonly security: SecurityService;
  private readonly providers: ChannelProviders;
  private readonly attachments: NotificationAttachments;
  private readonly templates: TemplateStore;
  private readonly limiter: ChannelLimiter;
  readonly queue: DeliveryQueue;
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    @Inject(APP_CONFIG) config: AppConfig,
    prisma: PrismaService,
    security: SecurityService,
    providers: ChannelProviders,
    attachments: NotificationAttachments,
    templates: TemplateStore,
  ) {
    this.config = config;
    this.prisma = prisma;
    this.security = security;
    this.providers = providers;
    this.attachments = attachments;
    this.templates = templates;
    this.limiter = new ChannelLimiter(config.notifications.ratePerMinute);
    this.queue = config.notifications.redisUrl
      ? new BullmqQueue(config.notifications.redisUrl)
      : new InProcessQueue();
  }

  async onModuleInit(): Promise<void> {
    const seconds = this.config.notifications.pollIntervalSeconds;
    if (seconds === 0) return; // tests drive runDue() themselves
    if (this.config.role === "api") return; // the worker process delivers (D30)
    await this.queue.start((id) => this.process(id));
    this.timer = setInterval(() => void this.tick(), seconds * 1_000);
    this.timer.unref();
  }

  async onModuleDestroy(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    await this.queue.close();
  }

  private async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await this.runDue();
    } catch (error) {
      this.logger.error({ err: error }, "notification sweep failed");
    } finally {
      this.running = false;
    }
  }

  /**
   * Hands every due message to the queue: queued and due, or stuck in SENDING past its lease (a worker
   * died mid-send). In poller mode this processes them before returning. Returns how many were due.
   */
  async runDue(now = new Date()): Promise<number> {
    const due = await this.prisma.client.notificationMessage.findMany({
      where: {
        OR: [
          { status: "QUEUED", nextAttemptAt: { lte: now } },
          { status: "SENDING", leaseUntil: { lt: now } },
        ],
      },
      orderBy: [{ nextAttemptAt: "asc" }],
      take: BATCH,
      select: { id: true, attempts: true },
    });
    if (due.length === 0) return 0;
    if (this.queue.name === "poller") {
      for (const { id } of due) await this.process(id);
    } else {
      await this.queue.dispatch(due.map((row) => ({ id: row.id, attempt: row.attempts + 1 })));
    }
    return due.length;
  }

  /** One delivery attempt for one message, if it is due. Safe to call twice. */
  async process(messageId: string): Promise<void> {
    const db = this.prisma.client;
    const now = new Date();
    const row = await db.notificationMessage.findUnique({ where: { id: messageId } });
    if (!row) return;
    const due =
      (row.status === "QUEUED" && row.nextAttemptAt <= now) ||
      (row.status === "SENDING" && row.leaseUntil !== null && row.leaseUntil < now);
    if (!due) return;
    const channel = row.channel as Channel;

    if (row.attempts >= row.maxAttempts) {
      // A worker died during the last allowed attempt.
      await this.finish(
        row,
        { ok: false, code: "LEASE_EXPIRED", message: "The last attempt did not finish.", retryable: false },
        "unknown",
        0,
        false,
      );
      return;
    }
    const template = await this.templates.resolve(row.templateKey, channel);
    if (!template || !template.active) {
      await this.cancelInactive(row);
      return;
    }
    const waitMs = this.limiter.wait(channel, now.getTime());
    if (waitMs > 0) {
      await this.defer(row, new Date(now.getTime() + waitMs));
      return;
    }
    const recipientWait = await this.recipientWait(row, now);
    if (recipientWait) {
      await this.defer(row, recipientWait);
      return;
    }
    const claimed = await db.notificationMessage.updateMany({
      where: { id: row.id, version: row.version },
      data: {
        status: "SENDING",
        leaseUntil: new Date(now.getTime() + LEASE_MS),
        attempts: row.attempts + 1,
        version: { increment: 1 },
      },
    });
    if (claimed.count !== 1) return;
    this.limiter.record(channel, now.getTime());
    const claimedRow = { ...row, status: "SENDING", attempts: row.attempts + 1, version: row.version + 1 };

    const provider = this.providers.for(channel);
    const started = Date.now();
    try {
      const secrets = row.secretPayload
        ? (JSON.parse(this.security.openNotificationSecrets(row.id, row.secretPayload)) as Record<
            string,
            string
          >)
        : {};
      const values = { ...(row.variables as Record<string, string>), ...secrets };
      const text = render({ subject: template.subject, body: template.body }, values);
      const files = await this.attachments.resolve((row.attachments as AttachmentSpec[] | null) ?? []);
      const sent = await provider.send({
        channel,
        to: row.recipient,
        subject: text.subject,
        body: text.body,
        templateKey: row.templateKey,
        dltTemplateId: template.dltTemplateId,
        attachments: files,
      });
      await this.finish(
        claimedRow,
        { ok: true, providerMessageId: sent.providerMessageId, subject: text.subject },
        provider.name,
        Date.now() - started,
        true,
      );
    } catch (error) {
      const failure =
        error instanceof DeliveryError
          ? error
          : new DeliveryError("UNEXPECTED", "Unexpected error while sending.", true);
      if (!(error instanceof DeliveryError))
        this.logger.error({ err: error, messageId: row.id }, "unexpected send error");
      await this.finish(
        claimedRow,
        { ok: false, code: failure.code, message: failure.message, retryable: failure.retryable },
        provider.name,
        Date.now() - started,
        true,
      );
    }
  }

  private async finish(
    row: MessageRow,
    outcome:
      | { ok: true; providerMessageId: string; subject: string | null }
      | { ok: false; code: string; message: string; retryable: boolean },
    provider: string,
    durationMs: number,
    recordAttempt: boolean,
  ): Promise<void> {
    const now = new Date();
    const retry = !outcome.ok && outcome.retryable && row.attempts < row.maxAttempts;
    const data: Prisma.NotificationMessageUpdateManyMutationInput = outcome.ok
      ? {
          status: "SENT",
          sentAt: now,
          leaseUntil: null,
          secretPayload: null,
          provider,
          providerMessageId: outcome.providerMessageId,
          subject: outcome.subject,
          lastErrorCode: null,
          lastError: null,
        }
      : retry
        ? {
            status: "QUEUED",
            leaseUntil: null,
            nextAttemptAt: new Date(
              now.getTime() +
                retryDelaySeconds(this.config.notifications.retryBaseSeconds, row.attempts) * 1_000,
            ),
            provider,
            lastErrorCode: outcome.code.slice(0, 60),
            lastError: outcome.message.slice(0, 300),
          }
        : {
            status: "FAILED",
            failedAt: now,
            leaseUntil: null,
            secretPayload: null,
            provider,
            lastErrorCode: outcome.code.slice(0, 60),
            lastError: outcome.message.slice(0, 300),
          };
    await this.prisma.client.$transaction(async (tx) => {
      const updated = await tx.notificationMessage.updateMany({
        where: { id: row.id, version: row.version },
        data: { ...data, version: { increment: 1 } },
      });
      if (updated.count !== 1 || !recordAttempt) return;
      await tx.notificationAttempt.create({
        data: {
          messageId: row.id,
          attempt: row.attempts,
          provider,
          outcome: outcome.ok ? "SENT" : retry ? "RETRY" : "FAILED",
          errorCode: outcome.ok ? null : outcome.code.slice(0, 60),
          errorMessage: outcome.ok ? null : outcome.message.slice(0, 300),
          durationMs: Math.max(0, Math.round(durationMs)),
        },
      });
    });
    if (!outcome.ok) {
      this.logger.warn(
        { messageId: row.id, template: row.templateKey, channel: row.channel, code: outcome.code, retry },
        "notification attempt failed",
      );
    }
  }

  private async defer(row: MessageRow, until: Date): Promise<void> {
    await this.prisma.client.notificationMessage.updateMany({
      where: { id: row.id, version: row.version, status: "QUEUED" },
      data: { nextAttemptAt: until, version: { increment: 1 } },
    });
  }

  private async cancelInactive(row: MessageRow): Promise<void> {
    await this.prisma.client.notificationMessage.updateMany({
      where: { id: row.id, version: row.version },
      data: {
        status: "CANCELLED",
        cancelledAt: new Date(),
        leaseUntil: null,
        secretPayload: null,
        lastErrorCode: "TEMPLATE_INACTIVE",
        lastError: "The template was switched off before the message was sent.",
        version: { increment: 1 },
      },
    });
  }

  /** When this recipient may receive again, or null if now (per-recipient hourly limit). */
  private async recipientWait(row: MessageRow, now: Date): Promise<Date | null> {
    const limit = this.config.notifications.recipientHourlyLimit;
    const since = new Date(now.getTime() - 3_600_000);
    const recent = await this.prisma.client.notificationMessage.findMany({
      where: { recipient: row.recipient, status: "SENT", sentAt: { gt: since } },
      orderBy: [{ sentAt: "asc" }],
      select: { sentAt: true },
      take: limit,
    });
    if (recent.length < limit) return null;
    const oldest = recent[0]?.sentAt ?? now;
    return new Date(oldest.getTime() + 3_600_000);
  }
}

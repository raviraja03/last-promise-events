import { randomUUID } from "node:crypto";

import { Inject, Injectable, Logger } from "@nestjs/common";

import type { RequestContext } from "../../common/auth/index.js";
import {
  ApiException,
  ErrorCode,
  invalidFields,
  invalidTransition,
  staleVersion,
} from "../../common/http/index.js";
import { type PageQuery, pageWindow } from "../../common/pagination/index.js";
import { APP_CONFIG, type AppConfig } from "../../config/index.js";
import { type Prisma, PrismaService, type PrismaTx } from "../../infrastructure/prisma/index.js";
import { SecurityService } from "../../infrastructure/security/index.js";
import { AuditService } from "../audit/index.js";
import { StaffAccountsService } from "../users/index.js";
import { ChannelProviders } from "./channel-providers.js";
import { NotificationDispatcher } from "./notification-dispatcher.js";
import type { AttachmentSpec } from "./notification-attachments.js";
import { type Channel, catalogEntry, type MessageStatus } from "./notification-catalog.js";
import { type ResolvedTemplate, TemplateStore } from "./template-store.js";
import {
  exampleValues,
  maskRecipient,
  render,
  splitSecrets,
  validateTemplate,
  validateVariables,
} from "./template-render.js";

/** Who to reach, per channel. A channel without an address, or whose template is off, is skipped. */
export interface Recipients {
  readonly EMAIL?: string | null;
  readonly SMS?: string | null;
  readonly PUSH?: readonly string[];
}

export interface NotifyInput {
  readonly templateKey: string;
  readonly to: Recipients;
  readonly variables: Record<string, string>;
  /** One business event notifies once: e.g. `booking.confirmed:<orderId>`; the channel is appended. */
  readonly dedupeKey?: string;
  readonly source?: { readonly type: string; readonly id: string };
  readonly attachments?: readonly AttachmentSpec[];
}

export interface MessageListQuery extends PageQuery {
  status?: MessageStatus[];
  channel?: Channel[];
  templateKey?: string;
  recipient?: string;
  sourceType?: string;
  sourceId?: string;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const E164 = /^\+[1-9][0-9]{7,14}$/;
const PUSH_TOKEN = /^[\x21-\x7e]{16,255}$/;

type MessageRow = Prisma.NotificationMessageGetPayload<object>;

/** What staff see of a message: never the address in full, never a secret. */
function messageView(row: MessageRow) {
  return {
    id: row.id,
    templateKey: row.templateKey,
    templateName: catalogEntry(row.templateKey)?.name ?? row.templateKey,
    channel: row.channel,
    audience: row.audience,
    recipient: row.recipientMasked,
    subject: row.subject,
    status: row.status,
    attempts: row.attempts,
    maxAttempts: row.maxAttempts,
    nextAttemptAt: row.status === "QUEUED" ? row.nextAttemptAt : null,
    lastErrorCode: row.lastErrorCode,
    lastError: row.lastError,
    provider: row.provider,
    sourceType: row.sourceType,
    sourceId: row.sourceId,
    sentAt: row.sentAt,
    failedAt: row.failedAt,
    cancelledAt: row.cancelledAt,
    version: row.version,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function templateView(template: ResolvedTemplate) {
  return {
    key: template.entry.key,
    channel: template.channel,
    name: template.entry.name,
    description: template.entry.description,
    audience: template.entry.audience,
    trigger: template.entry.trigger,
    active: template.active,
    locked: template.locked,
    customised: template.customised,
    version: template.version,
    updatedAt: template.updatedAt,
  };
}

/**
 * The notification engine's front door (D27): workflows call `notify` (inside their own transaction when
 * they have one, so a notification exists exactly when the business change does); staff manage templates,
 * read delivery logs, and retry or cancel messages.
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  private readonly config: AppConfig;
  private readonly prisma: PrismaService;
  private readonly security: SecurityService;
  private readonly templates: TemplateStore;
  private readonly audit: AuditService;
  private readonly staff: StaffAccountsService;
  private readonly dispatcher: NotificationDispatcher;
  private readonly providers: ChannelProviders;

  constructor(
    @Inject(APP_CONFIG) config: AppConfig,
    prisma: PrismaService,
    security: SecurityService,
    templates: TemplateStore,
    audit: AuditService,
    staff: StaffAccountsService,
    dispatcher: NotificationDispatcher,
    providers: ChannelProviders,
  ) {
    this.config = config;
    this.prisma = prisma;
    this.security = security;
    this.templates = templates;
    this.audit = audit;
    this.staff = staff;
    this.dispatcher = dispatcher;
    this.providers = providers;
  }

  /** Where operational alerts go, or null when unset. */
  get opsEmail(): string | null {
    return this.config.notifications.opsEmail ?? null;
  }

  // ─── Workflows ──────────────────────────────────────────────────────────────────────────────────────

  /**
   * Queues the template on every channel that has an address and an active template. Returns the IDs
   * created (an already-sent dedupe key creates nothing). Invalid variables are a programming error.
   */
  async notify(input: NotifyInput, tx?: PrismaTx): Promise<string[]> {
    const entry = catalogEntry(input.templateKey);
    if (!entry) throw new Error(`Unknown notification template ${input.templateKey}`);
    const problems = validateVariables(entry, input.variables);
    if (problems.length > 0) throw new Error(`${input.templateKey}: ${problems.join("; ")}`);
    const { plain, secret } = splitSecrets(entry, input.variables);
    const targets: { channel: Channel; to: string }[] = [];
    if (input.to.EMAIL) targets.push({ channel: "EMAIL", to: input.to.EMAIL.trim().toLowerCase() });
    if (input.to.SMS) targets.push({ channel: "SMS", to: input.to.SMS.trim() });
    for (const token of input.to.PUSH ?? []) targets.push({ channel: "PUSH", to: token.trim() });

    const db = tx ?? this.prisma.client;
    const created: string[] = [];
    for (const [index, target] of targets.entries()) {
      if (!entry.channels[target.channel]) continue;
      const template = await this.templates.resolve(entry.key, target.channel, tx);
      if (!template?.active) continue;
      if (!this.validAddress(target.channel, target.to)) {
        this.logger.warn(
          { template: entry.key, channel: target.channel },
          "notification skipped: invalid address",
        );
        continue;
      }
      const id = randomUUID();
      const suffix = target.channel === "PUSH" ? `${target.channel}:${index}` : target.channel;
      const result = await db.notificationMessage.createMany({
        data: [
          {
            id,
            templateKey: entry.key,
            channel: target.channel,
            audience: entry.audience,
            recipient: target.to,
            recipientMasked: maskRecipient(target.channel, target.to),
            variables: plain,
            secretPayload:
              Object.keys(secret).length > 0
                ? this.security.sealNotificationSecrets(id, JSON.stringify(secret))
                : null,
            attachments:
              input.attachments?.length && target.channel === "EMAIL" ? input.attachments.map((spec) => ({ kind: spec.kind, ref: spec.ref })) : undefined,
            status: "QUEUED",
            maxAttempts: this.config.notifications.maxAttempts,
            dedupeKey: input.dedupeKey ? `${input.dedupeKey}:${suffix}`.slice(0, 200) : null,
            sourceType: input.source?.type ?? null,
            sourceId: input.source?.id ?? null,
          },
        ],
        // A repeated business event (webhook replay, reconciliation) queues nothing new, without
        // aborting the caller's transaction.
        skipDuplicates: true,
      });
      if (result.count === 1) created.push(id);
    }
    return created;
  }

  async isActive(templateKey: string, channel: Channel): Promise<boolean> {
    return (await this.templates.resolve(templateKey, channel))?.active ?? false;
  }

  /** Communication history for one business record (e.g. a support ticket), newest first. */
  async forSource(type: string, id: string) {
    const rows = await this.prisma.client.notificationMessage.findMany({
      where: { sourceType: type, sourceId: id },
      orderBy: [{ createdAt: "desc" }],
      take: 100,
    });
    return rows.map(messageView);
  }

  private validAddress(channel: Channel, to: string): boolean {
    if (channel === "EMAIL") return to.length <= 320 && EMAIL.test(to);
    if (channel === "SMS") return E164.test(to);
    return PUSH_TOKEN.test(to);
  }

  // ─── Templates (staff) ──────────────────────────────────────────────────────────────────────────────

  async listTemplates() {
    return (await this.templates.all()).map(templateView);
  }

  private async loadTemplate(key: string, channel: Channel): Promise<ResolvedTemplate> {
    const template = await this.templates.resolve(key, channel);
    if (!template) throw new ApiException(ErrorCode.NOT_FOUND);
    return template;
  }

  async template(key: string, channel: Channel) {
    const template = await this.loadTemplate(key, channel);
    const defaults = template.entry.channels[channel];
    const names = await this.staff.namesOf([template.updatedById]);
    return {
      ...templateView(template),
      subject: template.subject,
      body: template.body,
      dltTemplateId: template.dltTemplateId,
      defaults: { subject: defaults?.subject ?? null, body: defaults?.body ?? "" },
      variables: template.entry.variables.map((variable) => ({
        name: variable.name,
        description: variable.description,
        example: variable.secret ? null : variable.example,
        secret: variable.secret ?? false,
        optional: variable.optional ?? false,
      })),
      attachments: template.entry.attachments ?? null,
      updatedByName: template.updatedById ? (names.get(template.updatedById) ?? null) : null,
      preview: render(
        { subject: template.subject, body: template.body },
        exampleValues(template.entry.variables),
      ),
    };
  }

  /** Renders unsaved text with example values, reporting what would be refused on save. */
  async preview(key: string, channel: Channel, text: { subject: string | null; body: string }) {
    const template = await this.loadTemplate(key, channel);
    const problems = validateTemplate(template.entry, channel, text);
    return {
      valid: Object.keys(problems).length === 0,
      problems,
      rendered: render(text, exampleValues(template.entry.variables)),
    };
  }

  async updateTemplate(
    context: RequestContext,
    staffId: string,
    key: string,
    channel: Channel,
    input: {
      subject: string | null;
      body: string;
      active: boolean;
      dltTemplateId: string | null;
      version: number;
    },
  ) {
    const template = await this.loadTemplate(key, channel);
    if (template.version !== input.version) throw staleVersion();
    const problems = validateTemplate(template.entry, channel, input);
    if (channel !== "SMS" && input.dltTemplateId)
      problems.dltTemplateId = "Only SMS templates have a DLT template ID.";
    if (Object.keys(problems).length > 0) throw invalidFields(problems);
    if (input.active && template.locked) {
      throw new ApiException(ErrorCode.CONFLICT, {
        message: template.locked,
        details: [{ path: "active", message: template.locked, code: "WORKFLOW_NOT_READY" }],
      });
    }
    if (input.active && channel === "SMS" && !input.dltTemplateId) {
      throw invalidFields({ dltTemplateId: "An active SMS template needs its DLT template ID." });
    }
    const data = {
      subject: channel === "SMS" ? null : input.subject,
      body: input.body,
      active: input.active,
      dltTemplateId: channel === "SMS" ? input.dltTemplateId : null,
      updatedById: staffId,
    };
    await this.prisma.client.$transaction(async (tx) => {
      if (template.customised) {
        const updated = await tx.notificationTemplate.updateMany({
          where: { key, channel, version: input.version },
          data: { ...data, version: { increment: 1 } },
        });
        if (updated.count !== 1) throw staleVersion();
      } else {
        await tx.notificationTemplate.create({ data: { key, channel, ...data } });
      }
      await this.audit.record(
        context,
        {
          action: "notification.template_updated",
          targetType: "notification_template",
          targetId: `${key}:${channel}`,
          permissionKey: "notifications.templates.manage",
          before: { subject: template.subject, body: template.body, active: template.active },
          after: {
            subject: data.subject,
            body: data.body,
            active: data.active,
            dltTemplateId: data.dltTemplateId,
          },
        },
        tx,
      );
    });
    return this.template(key, channel);
  }

  /** Drops the staff edit: the code's default text and status apply again. */
  async resetTemplate(context: RequestContext, key: string, channel: Channel, version: number) {
    const template = await this.loadTemplate(key, channel);
    if (!template.customised) throw invalidTransition("DEFAULT", "reset");
    if (template.version !== version) throw staleVersion();
    await this.prisma.client.$transaction(async (tx) => {
      const removed = await tx.notificationTemplate.deleteMany({ where: { key, channel, version } });
      if (removed.count !== 1) throw staleVersion();
      await this.audit.record(
        context,
        {
          action: "notification.template_reset",
          targetType: "notification_template",
          targetId: `${key}:${channel}`,
          permissionKey: "notifications.templates.manage",
          before: { subject: template.subject, body: template.body, active: template.active },
        },
        tx,
      );
    });
    return this.template(key, channel);
  }

  // ─── Logs and failed messages (staff) ───────────────────────────────────────────────────────────────

  async list(query: MessageListQuery) {
    const where: Prisma.NotificationMessageWhereInput = {
      ...(query.status?.length ? { status: { in: query.status } } : {}),
      ...(query.channel?.length ? { channel: { in: query.channel } } : {}),
      ...(query.templateKey ? { templateKey: query.templateKey } : {}),
      // An exact address only: no partial matching on personal data.
      ...(query.recipient ? { recipient: query.recipient.trim().toLowerCase() } : {}),
      ...(query.sourceType ? { sourceType: query.sourceType } : {}),
      ...(query.sourceId ? { sourceId: query.sourceId } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.client.notificationMessage.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        ...pageWindow(query),
      }),
      this.prisma.client.notificationMessage.count({ where }),
    ]);
    return { items: rows.map(messageView), total };
  }

  async detail(id: string) {
    const row = await this.prisma.client.notificationMessage.findUnique({
      where: { id },
      include: { attemptLog: { orderBy: [{ attempt: "asc" }] } },
    });
    if (!row) throw new ApiException(ErrorCode.NOT_FOUND);
    const entry = catalogEntry(row.templateKey);
    const names = await this.staff.namesOf([row.cancelledById]);
    return {
      ...messageView(row),
      // Non-secret values only; secret ones are listed by name.
      variables: row.variables,
      secretVariables:
        entry?.variables.filter((variable) => variable.secret).map((variable) => variable.name) ?? [],
      secretsHeld: row.secretPayload !== null,
      attachmentCount: Array.isArray(row.attachments) ? row.attachments.length : 0,
      cancelledByName: row.cancelledById ? (names.get(row.cancelledById) ?? null) : null,
      attemptLog: row.attemptLog.map((attempt) => ({
        attempt: attempt.attempt,
        provider: attempt.provider,
        outcome: attempt.outcome,
        errorCode: attempt.errorCode,
        errorMessage: attempt.errorMessage,
        durationMs: attempt.durationMs,
        createdAt: attempt.createdAt,
      })),
    };
  }

  /** Sends a failed (or cancelled) message again, with a fresh set of attempts. */
  async retry(context: RequestContext, id: string, version: number) {
    const row = await this.prisma.client.notificationMessage.findUnique({ where: { id } });
    if (!row) throw new ApiException(ErrorCode.NOT_FOUND);
    if (row.version !== version) throw staleVersion();
    this.assertRetryable(row);
    await this.prisma.client.$transaction(async (tx) => {
      const updated = await tx.notificationMessage.updateMany({
        where: { id, version },
        data: this.requeueData(row),
      });
      if (updated.count !== 1) throw staleVersion();
      await this.audit.record(
        context,
        {
          action: "notification.retried",
          targetType: "notification_message",
          targetId: id,
          permissionKey: "notifications.manage",
          before: { status: row.status, attempts: row.attempts, lastErrorCode: row.lastErrorCode },
          after: { status: "QUEUED" },
        },
        tx,
      );
    });
    return this.detail(id);
  }

  /** Requeues every retryable failed message (optionally one template), at most 100 at a time. */
  async retryFailed(context: RequestContext, templateKey: string | undefined) {
    const rows = await this.prisma.client.notificationMessage.findMany({
      where: { status: "FAILED", ...(templateKey ? { templateKey } : {}) },
      orderBy: [{ failedAt: "asc" }],
      take: 100,
    });
    let retried = 0;
    let skipped = 0;
    for (const row of rows) {
      try {
        this.assertRetryable(row);
      } catch {
        skipped += 1;
        continue;
      }
      const updated = await this.prisma.client.notificationMessage.updateMany({
        where: { id: row.id, version: row.version },
        data: this.requeueData(row),
      });
      retried += updated.count;
    }
    await this.audit.record(context, {
      action: "notification.failed_retried",
      targetType: "notification_message",
      targetId: templateKey ?? "all",
      permissionKey: "notifications.manage",
      after: { retried, skipped },
    });
    return { retried, skipped };
  }

  async cancel(context: RequestContext, staffId: string, id: string, version: number, reason: string) {
    const row = await this.prisma.client.notificationMessage.findUnique({ where: { id } });
    if (!row) throw new ApiException(ErrorCode.NOT_FOUND);
    if (row.version !== version) throw staleVersion();
    if (row.status !== "QUEUED") throw invalidTransition(row.status, "cancel");
    await this.prisma.client.$transaction(async (tx) => {
      const updated = await tx.notificationMessage.updateMany({
        where: { id, version, status: "QUEUED" },
        data: {
          status: "CANCELLED",
          cancelledAt: new Date(),
          cancelledById: staffId,
          secretPayload: null,
          version: { increment: 1 },
        },
      });
      if (updated.count !== 1) throw staleVersion();
      await this.audit.record(
        context,
        {
          action: "notification.cancelled",
          targetType: "notification_message",
          targetId: id,
          permissionKey: "notifications.manage",
          before: { status: row.status },
          after: { status: "CANCELLED" },
          reason,
        },
        tx,
      );
    });
    return this.detail(id);
  }

  private assertRetryable(row: MessageRow): void {
    if (row.status !== "FAILED" && row.status !== "CANCELLED") throw invalidTransition(row.status, "retry");
    const entry = catalogEntry(row.templateKey);
    if (entry?.variables.some((variable) => variable.secret) && row.secretPayload === null) {
      throw new ApiException(ErrorCode.CONFLICT, {
        message: "This message carried a one-time link or code that was wiped. Ask for a new one instead.",
        details: [{ path: "status", message: "secrets wiped", code: "SECRETS_EXPIRED" }],
      });
    }
  }

  private requeueData(row: MessageRow): Prisma.NotificationMessageUpdateManyMutationInput {
    return {
      status: "QUEUED",
      nextAttemptAt: new Date(),
      maxAttempts: Math.min(20, row.attempts + this.config.notifications.maxAttempts),
      failedAt: null,
      cancelledAt: null,
      cancelledById: null,
      version: { increment: 1 },
    };
  }

  // ─── Monitoring ─────────────────────────────────────────────────────────────────────────────────────

  async monitoring(now = new Date()) {
    const since = new Date(now.getTime() - 86_400_000);
    const db = this.prisma.client;
    const [byStatus, byChannel, queued, oldest, errors, attempts] = await Promise.all([
      db.notificationMessage.groupBy({
        by: ["status"],
        where: { createdAt: { gte: since } },
        _count: { _all: true },
      }),
      db.notificationMessage.groupBy({
        by: ["channel", "status"],
        where: { createdAt: { gte: since } },
        _count: { _all: true },
      }),
      db.notificationMessage.count({ where: { status: { in: ["QUEUED", "SENDING"] } } }),
      db.notificationMessage.findFirst({
        where: { status: "QUEUED", nextAttemptAt: { lte: now } },
        orderBy: [{ nextAttemptAt: "asc" }],
        select: { nextAttemptAt: true },
      }),
      db.notificationAttempt.groupBy({
        by: ["errorCode"],
        where: { createdAt: { gte: since }, outcome: { not: "SENT" } },
        _count: { _all: true },
        orderBy: { _count: { errorCode: "desc" } },
        take: 10,
      }),
      db.notificationAttempt.groupBy({
        by: ["outcome"],
        where: { createdAt: { gte: since } },
        _count: { _all: true },
      }),
    ]);
    const count = (rows: { _count: { _all: number } }[]) =>
      rows.reduce((sum, row) => sum + row._count._all, 0);
    const sent = count(attempts.filter((row) => row.outcome === "SENT"));
    const failedAttempts = count(attempts.filter((row) => row.outcome !== "SENT"));
    return {
      windowHours: 24,
      queue: this.dispatcher.queue.name,
      providers: {
        EMAIL: this.providers.for("EMAIL").name,
        SMS: this.providers.sms.name,
        PUSH: this.providers.push.name,
      },
      byStatus: Object.fromEntries(byStatus.map((row) => [row.status, row._count._all])),
      byChannel: byChannel.map((row) => ({
        channel: row.channel,
        status: row.status,
        count: row._count._all,
      })),
      backlog: queued,
      oldestDueSeconds: oldest
        ? Math.max(0, Math.round((now.getTime() - oldest.nextAttemptAt.getTime()) / 1_000))
        : 0,
      attemptFailureRate: sent + failedAttempts > 0 ? failedAttempts / (sent + failedAttempts) : 0,
      topErrors: errors.map((row) => ({ code: row.errorCode ?? "UNKNOWN", count: row._count._all })),
    };
  }
}

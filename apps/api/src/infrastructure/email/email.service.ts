import { randomUUID } from "node:crypto";

import { Inject, Injectable, Logger, type OnModuleDestroy } from "@nestjs/common";
import nodemailer, { type Transporter } from "nodemailer";

import { APP_CONFIG, type AppConfig } from "../../config/index.js";

export interface EmailAttachment {
  readonly filename: string;
  readonly contentType: string;
  readonly content: Buffer;
  /** Set to show the attachment inline (referenced as cid:<id> in HTML mail). */
  readonly cid?: string;
}

export interface EmailMessage {
  readonly to: string;
  readonly subject: string;
  readonly text: string;
  /** Template name, for the outbox listing and (later) provider analytics. */
  readonly template: string;
  readonly attachments?: readonly EmailAttachment[];
}

export interface OutboxEntry {
  readonly id: string;
  readonly to: string;
  readonly subject: string;
  readonly text: string;
  readonly template: string;
  readonly attachments: readonly { filename: string; contentType: string; bytes: number }[];
  readonly queuedAt: string;
}

/**
 * A send that did not succeed. `retryable` is false for refusals that a retry cannot fix (a permanent
 * SMTP 5xx answer). The message never contains the recipient or the content.
 */
export class EmailDeliveryError extends Error {
  readonly code: string;
  readonly retryable: boolean;

  constructor(code: string, message: string, retryable: boolean) {
    super(message);
    this.name = "EmailDeliveryError";
    this.code = code;
    this.retryable = retryable;
  }
}

const OUTBOX_LIMIT = 50;

/** Maps a transport failure to a safe code; SMTP 5xx answers are permanent, everything else retryable. */
export function classifySmtpError(error: unknown): EmailDeliveryError {
  const details = (error ?? {}) as { code?: unknown; responseCode?: unknown };
  const responseCode = typeof details.responseCode === "number" ? details.responseCode : undefined;
  const code = typeof details.code === "string" ? details.code.slice(0, 40) : "SMTP_ERROR";
  if (responseCode !== undefined) {
    return new EmailDeliveryError(
      `SMTP_${responseCode}`,
      `The mail server answered ${responseCode}.`,
      responseCode < 500,
    );
  }
  return new EmailDeliveryError(code, `The mail server could not be reached (${code}).`, true);
}

/**
 * Outbound e-mail port (D7, D27): the in-memory development outbox, or any SMTP relay. Production refuses
 * the outbox (env schema). Message content is never logged: it can carry one-time links.
 */
@Injectable()
export class EmailService implements OnModuleDestroy {
  private readonly logger = new Logger(EmailService.name);
  private readonly config: AppConfig;
  private readonly outbox: OutboxEntry[] = [];
  private transporter: Transporter | null = null;
  private simulated: { remaining: number; retryable: boolean } | null = null;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.config = config;
  }

  /** The provider name recorded with each delivery attempt. */
  get providerName(): string {
    return this.config.email.transport === "smtp" ? "smtp" : "dev-outbox";
  }

  async send(message: EmailMessage): Promise<{ id: string }> {
    if (this.simulated && this.simulated.remaining > 0 && !this.config.isProduction) {
      this.simulated.remaining -= 1;
      const { retryable } = this.simulated;
      if (this.simulated.remaining === 0) this.simulated = null;
      throw new EmailDeliveryError(
        retryable ? "SIMULATED_TEMPORARY" : "SIMULATED_PERMANENT",
        "Simulated failure (development).",
        retryable,
      );
    }
    if (this.config.email.transport === "smtp") return this.sendSmtp(message);
    if (this.config.isProduction) throw new EmailDeliveryError("NO_TRANSPORT", "No email transport.", false);
    const entry: OutboxEntry = {
      id: randomUUID(),
      to: message.to,
      subject: message.subject,
      text: message.text,
      template: message.template,
      attachments: (message.attachments ?? []).map((file) => ({
        filename: file.filename,
        contentType: file.contentType,
        bytes: file.content.length,
      })),
      queuedAt: new Date().toISOString(),
    };
    this.outbox.unshift(entry);
    this.outbox.length = Math.min(this.outbox.length, OUTBOX_LIMIT);
    this.logger.log(
      { emailId: entry.id, template: message.template },
      "email queued to the development outbox",
    );
    return { id: entry.id };
  }

  private async sendSmtp(message: EmailMessage): Promise<{ id: string }> {
    const transporter = this.smtpTransporter();
    try {
      const info = (await transporter.sendMail({
        from: this.config.email.from,
        to: message.to,
        subject: message.subject,
        text: message.text,
        attachments: (message.attachments ?? []).map((file) => ({
          filename: file.filename,
          contentType: file.contentType,
          content: file.content,
          ...(file.cid ? { cid: file.cid } : {}),
        })),
        headers: { "X-LP-Template": message.template },
      })) as { messageId?: string };
      const id = (info.messageId ?? randomUUID()).slice(0, 200);
      this.logger.log({ template: message.template }, "email accepted by the SMTP relay");
      return { id };
    } catch (error) {
      const failure = classifySmtpError(error);
      this.logger.warn({ template: message.template, code: failure.code }, "email refused or not sent");
      throw failure;
    }
  }

  private smtpTransporter(): Transporter {
    const smtp = this.config.email.smtp;
    if (!smtp) throw new EmailDeliveryError("NO_TRANSPORT", "SMTP is not configured.", false);
    this.transporter ??= nodemailer.createTransport({
      host: smtp.host,
      port: smtp.port,
      secure: smtp.secure,
      // Never send credentials or content over plain text.
      requireTLS: !smtp.secure,
      ...(smtp.user ? { auth: { user: smtp.user, pass: smtp.password ?? "" } } : {}),
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
      logger: false,
      debug: false,
    });
    return this.transporter;
  }

  onModuleDestroy(): void {
    this.transporter?.close();
  }

  /** Development and tests only: the most recent messages, newest first. */
  devOutbox(): readonly OutboxEntry[] {
    if (this.config.isProduction) return [];
    return this.outbox;
  }

  /** Development and tests only: the next `count` sends fail, temporarily or permanently. */
  simulateFailures(count: number, retryable: boolean): void {
    if (this.config.isProduction) return;
    this.simulated = count > 0 ? { remaining: count, retryable } : null;
  }
}

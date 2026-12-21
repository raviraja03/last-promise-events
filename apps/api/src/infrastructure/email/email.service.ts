import { randomUUID } from "node:crypto";

import { Inject, Injectable, Logger } from "@nestjs/common";

import { APP_CONFIG, type AppConfig } from "../../config/index.js";

export interface EmailMessage {
  readonly to: string;
  readonly subject: string;
  readonly text: string;
  /** Template name, for the outbox listing and (later) provider analytics. */
  readonly template: string;
}

export interface OutboxEntry extends EmailMessage {
  readonly id: string;
  readonly queuedAt: string;
}

const OUTBOX_LIMIT = 50;

/**
 * Outbound email port. Only the development outbox exists until the provider is chosen (D7); production
 * refuses to start with it (env schema). Messages are never logged: they carry one-time links.
 */
@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private readonly config: AppConfig;
  private readonly outbox: OutboxEntry[] = [];

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.config = config;
  }

  async send(message: EmailMessage): Promise<void> {
    if (this.config.email.transport !== "dev-outbox" || this.config.isProduction) {
      throw new Error("No email transport is configured");
    }
    const entry: OutboxEntry = { ...message, id: randomUUID(), queuedAt: new Date().toISOString() };
    this.outbox.unshift(entry);
    this.outbox.length = Math.min(this.outbox.length, OUTBOX_LIMIT);
    this.logger.log(
      { emailId: entry.id, template: message.template },
      "email queued to the development outbox",
    );
  }

  /** Development and tests only: the most recent messages, newest first. */
  devOutbox(): readonly OutboxEntry[] {
    if (this.config.isProduction) return [];
    return this.outbox;
  }
}

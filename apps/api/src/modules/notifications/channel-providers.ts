import { randomUUID } from "node:crypto";

import { Inject, Injectable, Logger } from "@nestjs/common";

import { APP_CONFIG, type AppConfig } from "../../config/index.js";
import { type EmailAttachment, EmailDeliveryError, EmailService } from "../../infrastructure/email/index.js";
import type { Channel } from "./notification-catalog.js";

export interface OutgoingMessage {
  readonly channel: Channel;
  readonly to: string;
  readonly subject: string | null;
  readonly body: string;
  readonly templateKey: string;
  readonly dltTemplateId: string | null;
  readonly attachments: readonly EmailAttachment[];
}

/** A failed send. `retryable` is false when trying again cannot help. Messages carry no personal data. */
export class DeliveryError extends Error {
  readonly code: string;
  readonly retryable: boolean;

  constructor(code: string, message: string, retryable: boolean) {
    super(message);
    this.name = "DeliveryError";
    this.code = code;
    this.retryable = retryable;
  }
}

export interface ChannelProvider {
  readonly name: string;
  send(message: OutgoingMessage): Promise<{ providerMessageId: string }>;
}

/** E-mail through the shared EmailService (development outbox or SMTP). */
@Injectable()
export class EmailChannelProvider implements ChannelProvider {
  private readonly email: EmailService;

  constructor(email: EmailService) {
    this.email = email;
  }

  get name(): string {
    return this.email.providerName;
  }

  async send(message: OutgoingMessage) {
    try {
      const { id } = await this.email.send({
        to: message.to,
        subject: message.subject ?? "",
        text: message.body,
        template: message.templateKey,
        attachments: message.attachments,
      });
      return { providerMessageId: id };
    } catch (error) {
      if (error instanceof EmailDeliveryError)
        throw new DeliveryError(error.code, error.message, error.retryable);
      throw new DeliveryError("EMAIL_ERROR", "The e-mail could not be sent.", true);
    }
  }
}

export interface FakeSent {
  readonly id: string;
  readonly channel: Channel;
  readonly to: string;
  readonly subject: string | null;
  readonly body: string;
  readonly dltTemplateId: string | null;
  readonly at: string;
}

/**
 * Stand-in for SMS (DLT registration pending) and push (mobile integration pending), D27. Keeps what it
 * "sent" in memory outside production and refuses everything in production. Nothing leaves the process.
 */
export class FakeChannelProvider implements ChannelProvider {
  readonly name: string;
  private readonly logger = new Logger(FakeChannelProvider.name);
  private readonly sent: FakeSent[] = [];
  private failures: { remaining: number; retryable: boolean } | null = null;
  private readonly production: boolean;

  constructor(name: string, production: boolean) {
    this.name = name;
    this.production = production;
  }

  async send(message: OutgoingMessage) {
    if (this.production)
      throw new DeliveryError("NO_PROVIDER", `No ${message.channel} provider is configured.`, false);
    if (this.failures && this.failures.remaining > 0) {
      this.failures.remaining -= 1;
      const { retryable } = this.failures;
      if (this.failures.remaining === 0) this.failures = null;
      throw new DeliveryError(
        retryable ? "SIMULATED_TEMPORARY" : "SIMULATED_PERMANENT",
        "Simulated failure.",
        retryable,
      );
    }
    if (message.channel === "SMS" && !message.dltTemplateId) {
      throw new DeliveryError("DLT_TEMPLATE_MISSING", "SMS needs a DLT template ID.", false);
    }
    const entry: FakeSent = {
      id: `fake_${randomUUID()}`,
      channel: message.channel,
      to: message.to,
      subject: message.subject,
      body: message.body,
      dltTemplateId: message.dltTemplateId,
      at: new Date().toISOString(),
    };
    this.sent.unshift(entry);
    this.sent.length = Math.min(this.sent.length, 50);
    this.logger.log(
      { channel: message.channel, template: message.templateKey },
      "fake provider accepted a message",
    );
    return { providerMessageId: entry.id };
  }

  /** Development and tests only. */
  outbox(): readonly FakeSent[] {
    return this.production ? [] : this.sent;
  }

  /** Development and tests only: the next `count` sends fail. */
  simulateFailures(count: number, retryable: boolean): void {
    if (!this.production) this.failures = count > 0 ? { remaining: count, retryable } : null;
  }
}

/** The provider for each channel (provider abstraction, D27). */
@Injectable()
export class ChannelProviders {
  readonly sms: FakeChannelProvider;
  readonly push: FakeChannelProvider;
  private readonly email: EmailChannelProvider;

  constructor(@Inject(APP_CONFIG) config: AppConfig, email: EmailChannelProvider) {
    this.email = email;
    // Staging (D30) lets the fakes accept messages, so SMS and push flows can be exercised end to end.
    // Real production refuses them: no message silently disappears into a fake.
    const refuse = config.isProduction && !config.isStaging;
    this.sms = new FakeChannelProvider(`${config.notifications.smsProvider}-sms`, refuse);
    this.push = new FakeChannelProvider(`${config.notifications.pushProvider}-push`, refuse);
  }

  for(channel: Channel): ChannelProvider {
    if (channel === "EMAIL") return this.email;
    return channel === "SMS" ? this.sms : this.push;
  }
}

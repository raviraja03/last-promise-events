import { Injectable } from "@nestjs/common";

import type { EmailAttachment } from "../../infrastructure/email/index.js";
import { DeliveryError } from "./channel-providers.js";

/** Stored on the message: what to attach, resolved again at each attempt (nothing secret is stored). */
export interface AttachmentSpec {
  readonly kind: string;
  readonly ref: string;
}

/** Returns the file, or null when it no longer applies (e.g. a cancelled ticket). */
export type AttachmentResolver = (ref: string) => Promise<EmailAttachment | null>;

/**
 * Dependency inversion (ADR-004): owners of attachable content register a resolver here (the tickets
 * module registers "ticket-qr"), so the notifications module never imports them.
 */
@Injectable()
export class NotificationAttachments {
  private readonly resolvers = new Map<string, AttachmentResolver>();

  register(kind: string, resolver: AttachmentResolver): void {
    if (this.resolvers.has(kind))
      throw new Error(`An attachment resolver for ${kind} is already registered.`);
    this.resolvers.set(kind, resolver);
  }

  async resolve(specs: readonly AttachmentSpec[]): Promise<EmailAttachment[]> {
    const files: EmailAttachment[] = [];
    for (const spec of specs) {
      const resolver = this.resolvers.get(spec.kind);
      if (!resolver) throw new DeliveryError("ATTACHMENT_UNAVAILABLE", `No resolver for ${spec.kind}.`, true);
      const file = await resolver(spec.ref);
      if (file) files.push(file);
    }
    return files;
  }
}

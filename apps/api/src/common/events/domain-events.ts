import { Injectable, Logger } from "@nestjs/common";

/**
 * In-process domain events (ADR-004: modules react to each other's changes without importing each
 * other). `publish` awaits every handler before returning, so effects such as session revocation are
 * complete before the HTTP response. Handlers run after the publisher's transaction has committed.
 * A durable outbox replaces this for cross-process delivery when the worker exists.
 */
export interface DomainEvents {
  /**
   * Staff access changed (roles, grants, overrides, scopes, status, department). Every session of the
   * affected staff is revoked (ADR-006 §7) and permissions_version is bumped. `reduced` records whether
   * access may have been taken away (audit and a future grant cache).
   */
  "staff.access-changed": {
    readonly staffIds: readonly string[];
    readonly reduced: boolean;
    readonly reason: string;
  };
}

type Handler<K extends keyof DomainEvents> = (event: DomainEvents[K]) => Promise<void> | void;

@Injectable()
export class DomainEventBus {
  private readonly logger = new Logger(DomainEventBus.name);
  private readonly handlers = new Map<keyof DomainEvents, Handler<keyof DomainEvents>[]>();

  subscribe<K extends keyof DomainEvents>(name: K, handler: Handler<K>): void {
    const list = this.handlers.get(name) ?? [];
    list.push(handler as Handler<keyof DomainEvents>);
    this.handlers.set(name, list);
  }

  async publish<K extends keyof DomainEvents>(name: K, event: DomainEvents[K]): Promise<void> {
    for (const handler of this.handlers.get(name) ?? []) {
      try {
        await handler(event);
      } catch (error) {
        this.logger.error({ err: error, event: name }, "domain event handler failed");
        throw error;
      }
    }
  }
}

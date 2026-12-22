import { Inject, Injectable } from "@nestjs/common";

import { ApiException, ErrorCode } from "../../common/http/index.js";
import { APP_CONFIG, type AppConfig } from "../../config/index.js";

/**
 * A bulkhead for report SQL (D29). Reports are live aggregates over large tables, and one dashboard runs
 * up to ~19 statements at once, so without a limit a few staff opening reports took every connection in
 * the pool and bookings, check-in and the notification worker failed. At most `maxConcurrentQueries`
 * report statements run at a time in this process; the rest queue for `queueTimeoutMs`, then get a 503
 * with Retry-After. Export files pass every batch through the gate, so a long download does not hold a
 * slot between batches.
 */
@Injectable()
export class ReportGate {
  private readonly max: number;
  private readonly waitMs: number;
  private active = 0;
  private readonly waiting: (() => void)[] = [];

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.max = config.reports.maxConcurrentQueries;
    this.waitMs = config.reports.queueTimeoutMs;
  }

  /** Runs one report statement inside the limit. */
  async run<T>(work: () => Promise<T>): Promise<T> {
    await this.acquire();
    try {
      return await work();
    } finally {
      this.release();
    }
  }

  /** Statements running and waiting now (for tests and diagnostics). */
  load(): { readonly active: number; readonly waiting: number } {
    return { active: this.active, waiting: this.waiting.length };
  }

  private acquire(): Promise<void> {
    if (this.active < this.max) {
      this.active += 1;
      return Promise.resolve();
    }
    return new Promise<void>((resolve, reject) => {
      const grant = () => {
        clearTimeout(timer);
        this.active += 1;
        resolve();
      };
      const timer = setTimeout(() => {
        const index = this.waiting.indexOf(grant);
        if (index >= 0) this.waiting.splice(index, 1);
        reject(new ApiException(ErrorCode.SERVICE_UNAVAILABLE, { headers: { "Retry-After": "10" } }));
      }, this.waitMs);
      this.waiting.push(grant);
    });
  }

  private release(): void {
    this.active -= 1;
    this.waiting.shift()?.();
  }
}

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ApiException } from "../src/common/http/index.js";
import { type AppConfig, loadConfig } from "../src/config/index.js";
import { ReportGate } from "../src/modules/reports/report-gate.js";

const gateOf = (maxConcurrentQueries: number, queueTimeoutMs: number) =>
  new ReportGate({ reports: { maxConcurrentQueries, queueTimeoutMs } } as unknown as AppConfig);

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => (resolve = done));
  return { promise, resolve };
}

describe("report bulkhead (D29)", () => {
  it("runs at most the limit at once and hands slots over in arrival order", async () => {
    const gate = gateOf(2, 5_000);
    const blockers = [deferred(), deferred(), deferred()];
    const order: number[] = [];
    const runs = blockers.map((blocker, index) =>
      gate.run(async () => {
        order.push(index);
        await blocker.promise;
        return index;
      }),
    );
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(gate.load(), { active: 2, waiting: 1 });
    assert.deepEqual(order, [0, 1]);
    blockers[0]!.resolve();
    await runs[0];
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(order, [0, 1, 2]);
    blockers[1]!.resolve();
    blockers[2]!.resolve();
    assert.deepEqual(await Promise.all(runs), [0, 1, 2]);
    assert.deepEqual(gate.load(), { active: 0, waiting: 0 });
  });

  it("answers 503 with Retry-After when a statement waits too long, and frees the slot after a failure", async () => {
    const gate = gateOf(1, 30);
    const blocker = deferred();
    const first = gate.run(() => blocker.promise);
    await assert.rejects(
      gate.run(async () => "never"),
      (error: unknown) =>
        error instanceof ApiException && error.getStatus() === 503 && error.headers["Retry-After"] === "10",
    );
    assert.deepEqual(gate.load(), { active: 1, waiting: 0 });
    blocker.resolve();
    await first;
    await assert.rejects(
      gate.run(() => Promise.reject(new Error("query failed"))),
      /query failed/,
    );
    assert.equal(await gate.run(async () => "ok"), "ok");
    assert.deepEqual(gate.load(), { active: 0, waiting: 0 });
  });

  it("keeps at least one pool connection free for everything else", () => {
    assert.equal(loadConfig({}).reports.maxConcurrentQueries, 3);
    assert.equal(loadConfig({ DATABASE_POOL_MAX: "3" }).reports.maxConcurrentQueries, 2);
    assert.equal(loadConfig({ DATABASE_POOL_MAX: "1" }).reports.maxConcurrentQueries, 1);
    assert.equal(
      loadConfig({ REPORT_MAX_CONCURRENT_QUERIES: "8", DATABASE_POOL_MAX: "20" }).reports
        .maxConcurrentQueries,
      8,
    );
    assert.equal(loadConfig({}).reports.queueTimeoutMs, 20_000);
  });
});

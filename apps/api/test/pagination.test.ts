import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { z } from "zod";

import { ApiException } from "../src/common/http/index.js";
import {
  cursorQuerySchema,
  decodeCursor,
  encodeCursor,
  enumListFilter,
  pageMeta,
  pageQuerySchema,
  pageWindow,
  sortSchema,
  toOrderBy,
} from "../src/common/pagination/index.js";

describe("list query helpers", () => {
  it("parses page queries with defaults, coercion and limits", () => {
    assert.deepEqual(pageQuerySchema.parse({}), { page: 1, pageSize: 20 });
    assert.deepEqual(pageQuerySchema.parse({ page: "3", pageSize: "50" }), { page: 3, pageSize: 50 });
    assert.equal(pageQuerySchema.safeParse({ pageSize: "101" }).success, false);
    assert.equal(pageQuerySchema.safeParse({ page: "0" }).success, false);
    assert.deepEqual(pageWindow({ page: 3, pageSize: 50 }), { skip: 100, take: 50 });
    assert.deepEqual(pageMeta({ page: 2, pageSize: 20 }, 45), {
      page: 2,
      pageSize: 20,
      totalItems: 45,
      totalPages: 3,
    });
  });

  it("allow-lists sort fields", () => {
    const sort = sortSchema(["createdAt", "name"], "-createdAt");
    assert.deepEqual(sort.parse(undefined), [{ field: "createdAt", direction: "desc" }]);
    assert.deepEqual(sort.parse("name,-createdAt"), [
      { field: "name", direction: "asc" },
      { field: "createdAt", direction: "desc" },
    ]);
    assert.equal(sort.safeParse("password").success, false);
    assert.equal(sort.safeParse("name,name").success, false);
    assert.deepEqual(toOrderBy(sort.parse("-name")), [{ name: "desc" }]);
  });

  it("parses repeatable and comma-separated enum filters", () => {
    const status = enumListFilter(["OPEN", "WON"]);
    assert.deepEqual(status.parse("OPEN,WON"), ["OPEN", "WON"]);
    assert.deepEqual(status.parse(["OPEN", "WON"]), ["OPEN", "WON"]);
    assert.equal(status.parse(undefined), undefined);
    assert.equal(status.safeParse("DELETED").success, false);
  });

  it("round-trips cursors and rejects tampered ones as 400", () => {
    const position = z.object({ createdAt: z.string(), id: z.string() });
    const cursor = encodeCursor({ createdAt: "2026-12-19T00:00:00Z", id: "abc" });
    assert.deepEqual(decodeCursor(cursor, position), { createdAt: "2026-12-19T00:00:00Z", id: "abc" });
    for (const bad of ["not-base64!", encodeCursor({ other: 1 })]) {
      assert.throws(
        () => decodeCursor(bad, position),
        (error: unknown) => error instanceof ApiException && error.getStatus() === 400,
      );
    }
    assert.deepEqual(cursorQuerySchema.parse({}), { limit: 20 });
  });
});

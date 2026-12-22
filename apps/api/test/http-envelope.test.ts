import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { BadRequestException, NotFoundException } from "@nestjs/common";
import { ThrottlerException } from "@nestjs/throttler";

import { ApiException, ERROR_CODES, ErrorCode, mapException } from "../src/common/http/index.js";

describe("error mapping", () => {
  it("maps an exhausted database pool to 503 with Retry-After, not 500 (D29)", () => {
    for (const error of [
      new Error("timeout exceeded when trying to connect"),
      new Error("Transaction API error: Unable to start a transaction in the given time."),
      new Error("query failed", { cause: new Error("Connection terminated due to connection timeout") }),
    ]) {
      const mapped = mapException(error);
      assert.equal(mapped.status, 503);
      assert.equal(mapped.body.code, "SERVICE_UNAVAILABLE");
      assert.deepEqual(mapped.headers, { "Retry-After": "5" });
    }
    assert.equal(mapException(new Error("something else")).status, 500);
  });

  it("keeps ApiException code, status, message, details and fields", () => {
    const mapped = mapException(
      new ApiException(ErrorCode.CONFLICT, {
        message: "Slot already taken",
        details: [{ path: "slot", message: "x" }],
      }),
    );
    assert.equal(mapped.status, 409);
    assert.deepEqual(mapped.body, {
      code: "CONFLICT",
      message: "Slot already taken",
      details: [{ path: "slot", message: "x" }],
    });
  });

  it("never sends a custom message on 5xx", () => {
    const mapped = mapException(
      new ApiException(ErrorCode.INTERNAL_ERROR, { message: "db password is hunter2" }),
    );
    assert.equal(mapped.body.message, ERROR_CODES.INTERNAL_ERROR.message);
  });

  it("maps framework HttpExceptions by status with standard messages", () => {
    assert.equal(
      mapException(new NotFoundException("Cannot GET /secret/path")).body.message,
      ERROR_CODES.NOT_FOUND.message,
    );
    assert.equal(mapException(new BadRequestException()).body.code, "BAD_REQUEST");
    const throttled = mapException(new ThrottlerException());
    assert.equal(throttled.status, 429);
    assert.equal(throttled.body.code, "RATE_LIMITED");
  });

  it("maps unknown errors to INTERNAL_ERROR without leaking the message", () => {
    const mapped = mapException(new Error("ECONNREFUSED postgres://admin:hunter2@db"));
    assert.equal(mapped.status, 500);
    assert.equal(mapped.body.code, "INTERNAL_ERROR");
    assert.ok(!JSON.stringify(mapped).includes("hunter2"));
  });

  it("maps body-parser errors", () => {
    assert.equal(mapException({ type: "entity.too.large", status: 413 }).body.code, "PAYLOAD_TOO_LARGE");
    assert.equal(mapException({ type: "entity.parse.failed", status: 400 }).body.code, "BAD_REQUEST");
    assert.equal(
      mapException({ type: "encoding.unsupported", status: 415 }).body.code,
      "UNSUPPORTED_MEDIA_TYPE",
    );
  });

  it("gives every error code a status that matches its class", () => {
    for (const [code, spec] of Object.entries(ERROR_CODES)) {
      assert.ok(spec.status >= 400 && spec.status < 600, code);
      assert.ok(spec.message.length > 0, code);
    }
  });
});

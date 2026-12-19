import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

import { PrismaService } from "../src/infrastructure/prisma/index.js";
import { getJson, type RunningApp, startApp } from "./helpers.js";

describe("HTTP pipeline", () => {
  let running: RunningApp;
  before(async () => {
    running = await startApp();
  });
  after(async () => {
    await running.close();
  });
  const url = (path: string) => `${running.baseUrl}${path}`;

  describe("health", () => {
    it("GET /api/v1/health/live answers 200 in the success envelope", async () => {
      const response = await fetch(url("/api/v1/health/live"));
      assert.equal(response.status, 200);
      const body = await getJson(response);
      assert.equal(body.success, true);
      assert.equal(body.data.status, "ok");
      assert.equal(typeof body.data.uptimeSeconds, "number");
      assert.equal(body.requestId, response.headers.get("x-request-id"));
    });

    it("GET /api/v1/health/ready is 503 SERVICE_UNAVAILABLE without a database", async () => {
      const response = await fetch(url("/api/v1/health/ready"));
      assert.equal(response.status, 503);
      const body = await getJson(response);
      assert.equal(body.success, false);
      assert.equal(body.error.code, "SERVICE_UNAVAILABLE");
      assert.deepEqual(body.error.details, [
        { path: "database", message: "database is not configured", code: "DEPENDENCY_DOWN" },
      ]);
    });
  });

  describe("versioning and routing", () => {
    it("serves only under /api/v1", async () => {
      for (const path of ["/health/live", "/api/health/live", "/api/v2/health/live"]) {
        const response = await fetch(url(path));
        assert.equal(response.status, 404, path);
        assert.equal((await getJson(response)).error.code, "NOT_FOUND");
      }
    });
  });

  describe("security headers", () => {
    it("sends a strict CSP and hardening headers on API responses", async () => {
      const response = await fetch(url("/api/v1/health/live"));
      assert.match(response.headers.get("content-security-policy") ?? "", /default-src 'none'/);
      assert.equal(response.headers.get("x-frame-options"), "DENY");
      assert.equal(response.headers.get("x-content-type-options"), "nosniff");
      assert.equal(response.headers.get("referrer-policy"), "no-referrer");
      assert.equal(response.headers.get("cache-control"), "no-store");
      assert.equal(response.headers.get("x-powered-by"), null);
      assert.equal(response.headers.get("etag"), null);
    });
  });

  describe("correlation IDs", () => {
    it("echoes a safe upstream X-Request-Id", async () => {
      const response = await fetch(url("/api/v1/health/live"), {
        headers: { "X-Request-Id": "nginx-abc-123456" },
      });
      assert.equal(response.headers.get("x-request-id"), "nginx-abc-123456");
      assert.equal((await getJson(response)).requestId, "nginx-abc-123456");
    });

    it("replaces an unsafe X-Request-Id with a UUID", async () => {
      const response = await fetch(url("/api/v1/health/live"), { headers: { "X-Request-Id": "<script>" } });
      assert.match(response.headers.get("x-request-id") ?? "", /^[0-9a-f-]{36}$/);
    });

    it("tags errors raised before routing", async () => {
      const response = await fetch(url("/api/v1/probe/echo"), {
        method: "POST",
        headers: { "content-type": "application/json", "X-Request-Id": "early-reject-01" },
        body: "{bad json",
      });
      assert.equal(response.status, 400);
      const body = await getJson(response);
      assert.equal(body.error.code, "BAD_REQUEST");
      assert.equal(body.requestId, "early-reject-01");
    });
  });

  describe("validation", () => {
    it("returns parsed, coerced data and strips unknown keys", async () => {
      const response = await fetch(url("/api/v1/probe/echo"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "  Asha  ", email: "asha@example.com", guests: "120", isAdmin: true }),
      });
      assert.equal(response.status, 201);
      assert.deepEqual((await getJson(response)).data, {
        name: "Asha",
        email: "asha@example.com",
        guests: 120,
        tags: [],
      });
    });

    it("rejects invalid bodies with 422 VALIDATION_FAILED, details and fields", async () => {
      const response = await fetch(url("/api/v1/probe/echo"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "A", email: "nope", guests: 0, tags: ["ok", ""] }),
      });
      assert.equal(response.status, 422);
      const body = await getJson(response);
      assert.equal(body.success, false);
      assert.equal(body.error.code, "VALIDATION_FAILED");
      assert.equal(body.error.fields.name, "Name must be at least 2 characters");
      assert.equal(body.error.fields.email, "Enter a valid email");
      assert.ok(body.error.fields.guests);
      assert.ok(body.error.fields["tags.1"]);
      assert.ok(body.error.details.some((detail: { path: string }) => detail.path === "tags.1"));
    });

    it("validates query strings: pagination, allow-listed sort and enum filters", async () => {
      const ok = await fetch(
        url("/api/v1/probe/list?page=2&pageSize=10&sort=name,-createdAt&status=OPEN,WON"),
      );
      assert.equal(ok.status, 200);
      const body = await getJson(ok);
      assert.deepEqual(body.data.query, {
        page: 2,
        pageSize: 10,
        sort: [
          { field: "name", direction: "asc" },
          { field: "createdAt", direction: "desc" },
        ],
        status: ["OPEN", "WON"],
      });
      assert.deepEqual(body.meta, { page: 2, pageSize: 10, totalItems: 45, totalPages: 5 });

      for (const query of ["pageSize=1000", "sort=passwordHash", "status=DELETED", "page=abc"]) {
        const bad = await fetch(url(`/api/v1/probe/list?${query}`));
        assert.equal(bad.status, 422, query);
      }
    });

    it("refuses non-JSON bodies with 415 and oversized bodies with 413", async () => {
      const form = await fetch(url("/api/v1/probe/echo"), {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: "name=Asha",
      });
      assert.equal(form.status, 415);
      assert.equal((await getJson(form)).error.code, "UNSUPPORTED_MEDIA_TYPE");

      const big = await fetch(url("/api/v1/probe/echo"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "x".repeat(200_000) }),
      });
      assert.equal(big.status, 413);
      assert.equal((await getJson(big)).error.code, "PAYLOAD_TOO_LARGE");
    });
  });

  describe("errors", () => {
    it("hides internal error messages and stacks", async () => {
      const response = await fetch(url("/api/v1/probe/boom"));
      assert.equal(response.status, 500);
      const text = await response.text();
      assert.ok(!text.includes("hunter2"));
      assert.ok(!text.includes("ECONNREFUSED"));
      assert.ok(!text.includes("at "), "no stack trace");
      assert.equal(JSON.parse(text).error.code, "INTERNAL_ERROR");
    });
  });

  describe("OpenAPI", () => {
    it("serves Swagger UI and the OpenAPI document outside production", async () => {
      const ui = await fetch(url("/api/v1/docs"));
      assert.equal(ui.status, 200);
      assert.match(ui.headers.get("content-type") ?? "", /text\/html/);
      assert.match(ui.headers.get("content-security-policy") ?? "", /script-src 'self'/);

      const doc = await getJson(await fetch(url("/api/v1/docs/openapi.json")));
      assert.equal(doc.openapi, "3.0.0");
      assert.ok(doc.paths["/api/v1/health/live"].get);
      assert.ok(doc.paths["/api/v1/health/ready"].get);
      assert.ok(doc.components.schemas.ApiErrorEnvelope);
      const live = doc.paths["/api/v1/health/live"].get.responses["200"].content["application/json"].schema;
      assert.deepEqual(live.required, ["success", "data", "requestId"]);
      // Request bodies documented from the zod schema.
      const echo = doc.paths["/api/v1/probe/echo"].post.requestBody.content["application/json"].schema;
      assert.ok(echo.properties.email);
    });
  });
});

describe("HTTP pipeline (configured variants)", () => {
  it("does not serve Swagger when disabled", async () => {
    const running = await startApp({ env: { SWAGGER_ENABLED: "false" } });
    try {
      assert.equal((await fetch(`${running.baseUrl}/api/v1/docs`)).status, 404);
      assert.equal((await fetch(`${running.baseUrl}/api/v1/docs/openapi.json`)).status, 404);
    } finally {
      await running.close();
    }
  });

  it("rate limits with 429 RATE_LIMITED and Retry-After; health is exempt", async () => {
    const running = await startApp({ env: { RATE_LIMIT_MAX: "3", RATE_LIMIT_TTL_SECONDS: "60" } });
    try {
      const statuses: number[] = [];
      let last: Response | undefined;
      for (let i = 0; i < 4; i += 1) {
        last = await fetch(`${running.baseUrl}/api/v1/probe/throttled`);
        statuses.push(last.status);
      }
      assert.deepEqual(statuses, [200, 200, 200, 429]);
      assert.ok(last);
      assert.ok(Number(last.headers.get("retry-after")) > 0);
      assert.equal((await getJson(last)).error.code, "RATE_LIMITED");
      for (let i = 0; i < 5; i += 1) {
        assert.equal((await fetch(`${running.baseUrl}/api/v1/health/live`)).status, 200);
      }
    } finally {
      await running.close();
    }
  });

  it("answers CORS only for allow-listed origins", async () => {
    const running = await startApp({ env: { CORS_ALLOWED_ORIGINS: "https://admin.example.com" } });
    try {
      const allowed = await fetch(`${running.baseUrl}/api/v1/health/live`, {
        method: "OPTIONS",
        headers: { Origin: "https://admin.example.com", "Access-Control-Request-Method": "POST" },
      });
      assert.equal(allowed.headers.get("access-control-allow-origin"), "https://admin.example.com");
      assert.equal(allowed.headers.get("access-control-allow-credentials"), "true");

      // Errors raised before routing still carry CORS headers, so the browser can read them.
      const rejected = await fetch(`${running.baseUrl}/api/v1/probe/echo`, {
        method: "POST",
        headers: { Origin: "https://admin.example.com", "content-type": "text/plain" },
        body: "hello",
      });
      assert.equal(rejected.status, 415);
      assert.equal(rejected.headers.get("access-control-allow-origin"), "https://admin.example.com");

      const denied = await fetch(`${running.baseUrl}/api/v1/health/live`, {
        headers: { Origin: "https://evil.example.com" },
      });
      assert.equal(denied.headers.get("access-control-allow-origin"), null);
    } finally {
      await running.close();
    }
  });

  it("sends no CORS headers when no origins are configured", async () => {
    const running = await startApp();
    try {
      const response = await fetch(`${running.baseUrl}/api/v1/health/live`, {
        headers: { Origin: "https://admin.example.com" },
      });
      assert.equal(response.headers.get("access-control-allow-origin"), null);
    } finally {
      await running.close();
    }
  });

  it("reports an unreachable database as 503 within the readiness timeout", async () => {
    const running = await startApp({
      env: { DATABASE_URL: "postgresql://lp:lp@127.0.0.1:1/lp", DATABASE_READY_TIMEOUT_MS: "500" },
    });
    try {
      const started = Date.now();
      const response = await fetch(`${running.baseUrl}/api/v1/health/ready`);
      assert.equal(response.status, 503);
      const body = await getJson(response);
      assert.equal(body.error.code, "SERVICE_UNAVAILABLE");
      assert.match(body.error.details[0].message, /^database (is unreachable|did not respond in time)$/);
      assert.ok(Date.now() - started < 3_000);
      assert.ok(!JSON.stringify(body).includes("127.0.0.1:1"), "no connection details leak");
    } finally {
      await running.close();
    }
  });

  it("shuts down gracefully: stops listening and disconnects Prisma", async () => {
    const running = await startApp({ env: { DATABASE_URL: "postgresql://lp:lp@127.0.0.1:1/lp" } });
    const prisma = running.app.get(PrismaService);
    let disconnected = false;
    const original = prisma.onApplicationShutdown.bind(prisma);
    prisma.onApplicationShutdown = async () => {
      disconnected = true;
      await original();
    };
    const server = running.app.getHttpServer();
    await running.close();
    assert.equal(disconnected, true);
    assert.equal(server.listening, false);
  });
});

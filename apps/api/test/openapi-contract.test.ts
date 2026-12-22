import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";

import { AppModule } from "../src/app.module.js";
import { configureApp } from "../src/app.setup.js";
import { loadConfig } from "../src/config/index.js";
import { createOpenApiDocument } from "../src/openapi.js";

type Operation = {
  operationId?: string;
  security?: unknown[];
  parameters?: { name: string; in: string; required?: boolean }[];
  responses: Record<string, unknown>;
  tags?: string[];
};
type Doc = {
  openapi: string;
  paths: Record<string, Record<string, Operation>>;
  components: { schemas: Record<string, unknown>; securitySchemes: Record<string, unknown> };
};

// dist-test/test/ -> apps/api/openapi.json
const COMMITTED = join(import.meta.dirname, "..", "..", "openapi.json");

async function generate(): Promise<Doc> {
  const config = loadConfig({ NODE_ENV: "development", LOG_LEVEL: "silent", SWAGGER_ENABLED: "false" });
  const app = await NestFactory.create<NestExpressApplication>(AppModule.register(config), {
    logger: false,
    bodyParser: false,
  });
  configureApp(app, config);
  await app.init();
  const document = createOpenApiDocument(app) as unknown as Doc;
  await app.close();
  return JSON.parse(JSON.stringify(document)) as Doc;
}

function operations(doc: Doc) {
  return Object.entries(doc.paths).flatMap(([path, ops]) =>
    Object.entries(ops).map(([method, op]) => ({ path, method, op })),
  );
}

function refs(value: unknown, found: string[] = []): string[] {
  if (Array.isArray(value)) for (const item of value) refs(item, found);
  else if (value && typeof value === "object") {
    for (const [key, item] of Object.entries(value)) {
      if (key === "$ref" && typeof item === "string") found.push(item);
      else refs(item, found);
    }
  }
  return found;
}

/**
 * The published contract (D30, API integration handover): apps/api/openapi.json is what the customer
 * web and mobile developers build against, so it must match the code exactly and be well-formed.
 */
describe("OpenAPI contract (apps/api/openapi.json)", () => {
  it("matches the code: regenerate with `npm run openapi --workspace apps/api` after any API change", async () => {
    const committed = JSON.parse(readFileSync(COMMITTED, "utf8")) as Doc;
    const generated = await generate();
    const list = (doc: Doc) =>
      operations(doc)
        .map(({ method, path }) => `${method.toUpperCase()} ${path}`)
        .sort();
    assert.deepEqual(list(committed), list(generated), "operations differ: the committed spec is stale");
    assert.deepEqual(committed, generated, "schemas differ: the committed spec is stale");
  });

  it("is well-formed: unique operation IDs, resolvable references, declared path parameters, documented errors", () => {
    const doc = JSON.parse(readFileSync(COMMITTED, "utf8")) as Doc;
    assert.match(doc.openapi, /^3\./);
    const all = operations(doc);
    assert.ok(all.length > 200);
    const ids = all.map(({ op }) => op.operationId);
    assert.ok(ids.every(Boolean), "every operation has an operationId");
    assert.equal(new Set(ids).size, ids.length, "operationIds are unique");
    for (const ref of refs(doc)) {
      const match = /^#\/components\/schemas\/(.+)$/.exec(ref);
      assert.ok(match?.[1] && match[1] in doc.components.schemas, `unresolved $ref ${ref}`);
    }
    for (const { path, method, op } of all) {
      const label = `${method.toUpperCase()} ${path}`;
      for (const name of [...path.matchAll(/\{([^}]+)\}/g)].map((m) => m[1])) {
        assert.ok(
          op.parameters?.some((p) => p.in === "path" && p.name === name && p.required),
          `${label}: path parameter {${name}} is declared and required`,
        );
      }
      const codes = Object.keys(op.responses);
      assert.ok(
        codes.some((code) => /^2/.test(code)),
        `${label}: documents a success response`,
      );
      assert.ok(
        codes.some((code) => /^4/.test(code)),
        `${label}: documents error responses`,
      );
      assert.ok(op.tags && op.tags.length > 0, `${label}: is tagged`);
    }
  });

  it("documents authentication on every staff route and never publishes development routes", () => {
    const doc = JSON.parse(readFileSync(COMMITTED, "utf8")) as Doc;
    assert.ok("session" in doc.components.securitySchemes);
    // Sign-in steps carry their own one-time token (challenge, refresh, reset or invitation) in the body.
    const openStaffRoutes = new Set([
      "/api/v1/admin/auth/login",
      "/api/v1/admin/auth/mfa/verify",
      "/api/v1/admin/auth/mfa/enrol/start",
      "/api/v1/admin/auth/mfa/enrol/confirm",
      "/api/v1/admin/auth/refresh",
      "/api/v1/admin/auth/password/forgot",
      "/api/v1/admin/auth/password/reset",
      "/api/v1/admin/auth/invitations/inspect",
      "/api/v1/admin/auth/invitations/accept",
    ]);
    for (const { path, method, op } of operations(doc)) {
      assert.ok(!path.includes("/dev/"), `${path}: development routes stay out of the published spec`);
      if (!path.startsWith("/api/v1/admin/") || openStaffRoutes.has(path)) continue;
      assert.ok(op.security && op.security.length > 0, `${method.toUpperCase()} ${path}: declares security`);
    }
  });
});

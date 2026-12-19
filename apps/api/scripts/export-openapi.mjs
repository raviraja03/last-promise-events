// Writes apps/api/openapi.json from the compiled app without listening or touching a database.
// Run via `npm run openapi` (builds first). Used for CI artefacts and client generation.
import "reflect-metadata";

import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { NestFactory } from "@nestjs/core";

const apiRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const { AppModule } = await import("../dist/app.module.js");
const { configureApp } = await import("../dist/app.setup.js");
const { createOpenApiDocument } = await import("../dist/openapi.js");
const { loadConfig } = await import("../dist/config/index.js");

const config = loadConfig({ NODE_ENV: "development", LOG_LEVEL: "silent", SWAGGER_ENABLED: "false" });
const app = await NestFactory.create(AppModule.register(config), { logger: false, bodyParser: false });
configureApp(app, config);
await app.init();
const document = createOpenApiDocument(app);
await app.close();

const target = join(apiRoot, "openapi.json");
writeFileSync(target, `${JSON.stringify(document, null, 2)}\n`);
console.log(`OpenAPI document written to ${target} (${Object.keys(document.paths).length} paths)`);

import "reflect-metadata";

import { createServer, type Server } from "node:http";

import { Logger } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Logger as PinoLogger } from "nestjs-pino";

import { AppModule } from "./app.module.js";
import { type AppConfig, ConfigValidationError, loadConfig, productionWarnings } from "./config/index.js";
import { DependencyProbes } from "./modules/health/index.js";

/**
 * Background worker (D30, ADR-010): notification delivery (BullMQ consumer or the database poller)
 * and the booking-hold sweep. It serves no API routes. A small health listener on loopback answers
 * GET /health/live and GET /health/ready for systemd, the deploy script and the uptime monitor.
 * Run the API with APP_ROLE=api and this process with APP_ROLE=worker; both use the same build.
 */
function readConfig(): AppConfig {
  try {
    return loadConfig({ ...process.env, APP_ROLE: process.env.APP_ROLE ?? "worker" });
  } catch (error) {
    if (error instanceof ConfigValidationError) {
      process.stderr.write(`${error.message}\n`);
      process.exit(1);
    }
    throw error;
  }
}

function healthServer(probes: DependencyProbes): Server {
  return createServer((req, res) => {
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
      res.end(JSON.stringify(body));
    };
    if (req.method !== "GET") return send(405, { status: "method_not_allowed" });
    if (req.url === "/health/live")
      return send(200, { status: "ok", uptimeSeconds: Math.round(process.uptime()) });
    if (req.url === "/health/ready") {
      probes
        .readiness()
        .then((report) =>
          send(report.ready ? 200 : 503, { status: report.ready ? "ready" : "not_ready", ...report }),
        )
        .catch(() => send(503, { status: "not_ready" }));
      return;
    }
    send(404, { status: "not_found" });
  });
}

async function bootstrap(): Promise<void> {
  const config = readConfig();
  if (config.role === "api") {
    process.stderr.write("worker.js was started with APP_ROLE=api; use main.js for the API\n");
    process.exit(1);
  }
  const app = await NestFactory.createApplicationContext(AppModule.register(config), { bufferLogs: true });
  app.useLogger(app.get(PinoLogger));
  app.enableShutdownHooks(["SIGTERM", "SIGINT"]);

  const server = healthServer(app.get(DependencyProbes));
  for (const signal of ["SIGTERM", "SIGINT"] as const) {
    process.once(signal, () => {
      server.close();
      setTimeout(() => {
        process.stderr.write(`Shutdown exceeded ${config.http.shutdownTimeoutMs} ms; forcing exit\n`);
        process.exit(1);
      }, config.http.shutdownTimeoutMs).unref();
    });
  }
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(config.worker.healthPort, config.worker.healthHost, resolve);
  });
  for (const warning of productionWarnings(config)) Logger.warn(warning, "Worker");
  Logger.log(
    `Worker running (${config.environment}); health on http://${config.worker.healthHost}:${config.worker.healthPort}/health/ready`,
    "Worker",
  );
}

void bootstrap();

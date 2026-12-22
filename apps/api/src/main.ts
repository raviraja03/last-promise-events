import "reflect-metadata";

import { Logger } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";

import { configureApp } from "./app.setup.js";
import { AppModule } from "./app.module.js";
import { type AppConfig, ConfigValidationError, loadConfig, productionWarnings } from "./config/index.js";

function readConfig(): AppConfig {
  try {
    return loadConfig(process.env);
  } catch (error) {
    if (error instanceof ConfigValidationError) {
      // Names and rules only, never values.
      process.stderr.write(`${error.message}\n`);
      process.exit(1);
    }
    throw error;
  }
}

async function bootstrap(): Promise<void> {
  const config = readConfig();
  if (config.role === "worker") {
    process.stderr.write("main.js was started with APP_ROLE=worker; use worker.js for the worker\n");
    process.exit(1);
  }
  const app = await NestFactory.create<NestExpressApplication>(AppModule.register(config), {
    bufferLogs: true,
    bodyParser: false,
  });
  configureApp(app, config);

  // Graceful shutdown: on SIGTERM/SIGINT Nest stops accepting connections, lets in-flight requests
  // finish, runs onApplicationShutdown hooks (Prisma disconnect) and exits. A stuck shutdown is cut
  // off after SHUTDOWN_TIMEOUT_MS so systemd never has to SIGKILL a half-closed process.
  app.enableShutdownHooks(["SIGTERM", "SIGINT"]);
  for (const signal of ["SIGTERM", "SIGINT"] as const) {
    process.once(signal, () => {
      setTimeout(() => {
        process.stderr.write(`Shutdown exceeded ${config.http.shutdownTimeoutMs} ms; forcing exit\n`);
        process.exit(1);
      }, config.http.shutdownTimeoutMs).unref();
    });
  }

  const server = app.getHttpServer();
  // Outlive nginx's upstream keep-alive so it never reuses a socket the API has just closed.
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;

  await app.listen(config.port, config.host);
  for (const warning of productionWarnings(config)) Logger.warn(warning, "Bootstrap");
  Logger.log(
    `API listening on http://${config.host}:${config.port}/api/v1 (${config.environment}, role ${config.role})`,
    "Bootstrap",
  );
}

void bootstrap();

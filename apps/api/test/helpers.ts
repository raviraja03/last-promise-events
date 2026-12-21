import "reflect-metadata";

import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";

import { AppModule } from "../src/app.module.js";
import { configureApp } from "../src/app.setup.js";
import { type AppConfig, loadConfig } from "../src/config/index.js";
import { AUTHENTICATOR, type Authenticator } from "../src/modules/auth/index.js";
import { ProbeModule } from "./fixtures/probe.module.js";

export function testConfig(env: Record<string, string> = {}): AppConfig {
  // The notification poller is off in tests: they call NotificationDispatcher.runDue() themselves.
  return loadConfig({
    NODE_ENV: "test",
    LOG_LEVEL: "silent",
    NOTIFICATION_POLL_INTERVAL_SECONDS: "0",
    ...env,
  });
}

export interface RunningApp {
  readonly app: NestExpressApplication;
  readonly baseUrl: string;
  close(): Promise<void>;
}

/** Boots the real AppModule + pipeline (plus the probe routes) on an ephemeral port. */
export async function startApp(
  options: { env?: Record<string, string>; authenticator?: Authenticator; probes?: boolean } = {},
): Promise<RunningApp> {
  const config = testConfig(options.env);
  let builder = Test.createTestingModule({
    imports: [AppModule.register(config, { extraImports: options.probes === false ? [] : [ProbeModule] })],
  });
  if (options.authenticator)
    builder = builder.overrideProvider(AUTHENTICATOR).useValue(options.authenticator);
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ bodyParser: false, logger: false });
  configureApp(app, config);
  await app.listen(0, "127.0.0.1");
  const address = app.getHttpServer().address();
  if (!address || typeof address === "string") throw new Error("no address");
  return { app, baseUrl: `http://127.0.0.1:${address.port}`, close: () => app.close() };
}

export async function getJson(response: Response): Promise<Record<string, any>> {
  return (await response.json()) as Record<string, any>;
}

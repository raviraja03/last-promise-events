import { type DynamicModule, Global, Module } from "@nestjs/common";

import type { AppConfig } from "./env.schema.js";

/** Injection token for the validated AppConfig. Use `@Inject(APP_CONFIG) config: AppConfig`. */
export const APP_CONFIG = Symbol("APP_CONFIG");

/**
 * Global configuration module. The config is validated before Nest starts (see main.ts), so a broken
 * environment never gets as far as module initialisation; tests pass their own AppConfig.
 */
@Global()
@Module({})
export class ConfigModule {
  static register(config: AppConfig): DynamicModule {
    return {
      module: ConfigModule,
      providers: [{ provide: APP_CONFIG, useValue: config }],
      exports: [APP_CONFIG],
    };
  }
}

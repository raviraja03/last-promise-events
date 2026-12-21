import { type DynamicModule, Global, Module } from "@nestjs/common";

import type { AppConfig } from "../../config/index.js";
import { DevOutboxController } from "./dev-outbox.controller.js";
import { EmailService } from "./email.service.js";

@Global()
@Module({})
export class EmailModule {
  static register(config: AppConfig): DynamicModule {
    const devOutbox = !config.isProduction && config.email.transport === "dev-outbox";
    return {
      module: EmailModule,
      providers: [EmailService],
      exports: [EmailService],
      controllers: devOutbox ? [DevOutboxController] : [],
    };
  }
}

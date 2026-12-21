import { type DynamicModule, Module, type Type } from "@nestjs/common";
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import { LoggerModule } from "nestjs-pino";

import { ApiExceptionFilter } from "./common/http/api-exception.filter.js";
import { ResponseEnvelopeInterceptor } from "./common/http/response-envelope.interceptor.js";
import { createValidationPipe } from "./common/validation/validation.pipe.js";
import { type AppConfig, ConfigModule } from "./config/index.js";
import { EventsBusModule } from "./common/events/index.js";
import { EmailModule } from "./infrastructure/email/index.js";
import { PrismaModule } from "./infrastructure/prisma/index.js";
import { SecurityModule } from "./infrastructure/security/index.js";
import { StorageModule } from "./infrastructure/storage/index.js";
import { loggerOptions } from "./logging.js";
import { AuthGuard } from "./modules/auth/index.js";
import { DOMAIN_MODULES } from "./modules/index.js";
import { PermissionGuard } from "./modules/rbac/index.js";

export interface AppModuleOptions {
  /** Test-only extra modules (probe controllers). Never used by main.ts. */
  readonly extraImports?: readonly Type[];
}

/**
 * Root module. Cross-cutting behaviour is registered here, once, in this order:
 *   guards:  ThrottlerGuard → AuthGuard (who) → PermissionGuard (may they; deny by default)
 *   pipe:    Standard Schema (zod) validation → VALIDATION_FAILED 422
 *   interceptor: success envelope;  filter: error envelope
 */
@Module({})
export class AppModule {
  static register(config: AppConfig, options: AppModuleOptions = {}): DynamicModule {
    return {
      module: AppModule,
      imports: [
        ConfigModule.register(config),
        LoggerModule.forRoot(loggerOptions(config)),
        ThrottlerModule.forRoot({
          throttlers: [{ ttl: config.rateLimit.ttlSeconds * 1000, limit: config.rateLimit.max }],
        }),
        PrismaModule,
        SecurityModule,
        EmailModule.register(config),
        StorageModule.register(config),
        EventsBusModule,
        ...Object.values(DOMAIN_MODULES),
        ...(options.extraImports ?? []),
      ],
      providers: [
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: APP_GUARD, useExisting: AuthGuard },
        { provide: APP_GUARD, useExisting: PermissionGuard },
        { provide: APP_PIPE, useFactory: createValidationPipe },
        { provide: APP_INTERCEPTOR, useClass: ResponseEnvelopeInterceptor },
        { provide: APP_FILTER, useClass: ApiExceptionFilter },
      ],
    };
  }
}

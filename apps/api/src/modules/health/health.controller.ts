import { Controller, Get, HttpCode, HttpStatus } from "@nestjs/common";
import { ApiOkResponse, ApiOperation, ApiTags } from "@nestjs/swagger";
import { SkipThrottle } from "@nestjs/throttler";
import { z } from "zod";

import { ApiException } from "../../common/http/api-exception.js";
import { ErrorCode } from "../../common/http/error-codes.js";
import { successEnvelope } from "../../common/http/openapi-schemas.js";
import { PrismaService } from "../../infrastructure/prisma/index.js";
import { Public } from "../../common/auth/index.js";

const liveSchema = z.object({ status: z.literal("ok"), uptimeSeconds: z.number().int() });
const DATABASE_DOWN_MESSAGES = {
  not_configured: "database is not configured",
  timeout: "database did not respond in time",
  error: "database is unreachable",
} as const;

const readySchema = z.object({
  status: z.literal("ready"),
  checks: z.object({ database: z.object({ status: z.literal("up"), latencyMs: z.number().int() }) }),
});

/**
 * Probes for systemd, nginx and uptime monitors (ADR-010). Not rate limited, no auth, no secrets.
 * - live:  the process is up and serving HTTP. Never touches dependencies.
 * - ready: dependencies are reachable; 503 SERVICE_UNAVAILABLE otherwise, so a load balancer or a
 *          deploy script can wait for it. Restrict it to the internal network at nginx.
 */
@ApiTags("health")
@Public()
@SkipThrottle()
@Controller({ path: "health", version: "1" })
export class HealthController {
  private readonly prisma: PrismaService;

  constructor(prisma: PrismaService) {
    this.prisma = prisma;
  }

  @Get("live")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Liveness probe" })
  @ApiOkResponse({ description: "The process is serving HTTP.", standardSchema: successEnvelope(liveSchema) })
  live(): z.output<typeof liveSchema> {
    return { status: "ok", uptimeSeconds: Math.round(process.uptime()) };
  }

  @Get("ready")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Readiness probe (database reachable)" })
  @ApiOkResponse({ description: "Dependencies are reachable.", standardSchema: successEnvelope(readySchema) })
  async ready(): Promise<z.output<typeof readySchema>> {
    const database = await this.prisma.check();
    if (database.status !== "up") {
      throw new ApiException(ErrorCode.SERVICE_UNAVAILABLE, {
        details: [
          { path: "database", message: DATABASE_DOWN_MESSAGES[database.reason], code: "DEPENDENCY_DOWN" },
        ],
      });
    }
    return { status: "ready", checks: { database } };
  }
}

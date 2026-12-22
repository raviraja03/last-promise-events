import { Controller, Get, HttpCode, HttpStatus } from "@nestjs/common";
import { ApiOkResponse, ApiOperation, ApiTags } from "@nestjs/swagger";
import { SkipThrottle } from "@nestjs/throttler";
import { z } from "zod";

import { ApiException } from "../../common/http/api-exception.js";
import { ErrorCode } from "../../common/http/error-codes.js";
import { successEnvelope } from "../../common/http/openapi-schemas.js";
import { Public } from "../../common/auth/index.js";
import { DependencyProbes } from "./dependency-probes.js";

const liveSchema = z.object({ status: z.literal("ok"), uptimeSeconds: z.number().int() });
const DOWN_MESSAGES = {
  not_configured: "is not configured",
  timeout: "did not respond in time",
  error: "is unreachable",
} as const;

const upCheck = z.object({ status: z.literal("up"), latencyMs: z.number().int() });
const readySchema = z.object({
  status: z.literal("ready"),
  checks: z.object({ database: upCheck, redis: upCheck.optional(), storage: upCheck }),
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
  private readonly probes: DependencyProbes;

  constructor(probes: DependencyProbes) {
    this.probes = probes;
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
  @ApiOperation({ summary: "Readiness probe (database, Redis when configured, object storage)" })
  @ApiOkResponse({ description: "Dependencies are reachable.", standardSchema: successEnvelope(readySchema) })
  async ready(): Promise<z.output<typeof readySchema>> {
    const report = await this.probes.readiness();
    const details = Object.entries(report.checks).flatMap(([name, check]) =>
      check.status === "down"
        ? [{ path: name, message: `${name} ${DOWN_MESSAGES[check.reason]}`, code: "DEPENDENCY_DOWN" }]
        : [],
    );
    if (details.length > 0) throw new ApiException(ErrorCode.SERVICE_UNAVAILABLE, { details });
    return { status: "ready", checks: report.checks as z.output<typeof readySchema>["checks"] };
  }
}

import { Module } from "@nestjs/common";

import { HealthController } from "./health.controller.js";

/**
 * Health: liveness and readiness probes. Owns no tables. Execution-plan Phase 1.
 * Adds a Redis check when the queue lands (worker, execution-plan Phase 5+).
 */
@Module({ controllers: [HealthController] })
export class HealthModule {}

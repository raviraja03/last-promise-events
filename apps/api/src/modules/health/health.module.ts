import { Module } from "@nestjs/common";

import { DependencyProbes } from "./dependency-probes.js";
import { HealthController } from "./health.controller.js";

/**
 * Health: liveness and readiness probes (database, Redis when configured, object storage; D30).
 * Owns no tables. DependencyProbes is exported for the worker's health listener.
 */
@Module({ controllers: [HealthController], providers: [DependencyProbes], exports: [DependencyProbes] })
export class HealthModule {}

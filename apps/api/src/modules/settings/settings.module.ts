import { Module } from "@nestjs/common";

/**
 * Settings: System settings, feature flags and the public client config (min app version).
 *
 * Phase 3 (now): module boundary only. No routes, providers or table access yet.
 * Built in: execution-plan Phase 1, 10.
 * Owns (future): system_settings, feature_flags.
 * Depends on (exported services only, ADR-004): rbac.
 */
@Module({})
export class SettingsModule {}

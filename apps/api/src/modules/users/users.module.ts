import { Module } from "@nestjs/common";

/**
 * Users: Customer and staff accounts, profiles and consents.
 *
 * Phase 3 (now): module boundary only. No routes, providers or table access yet.
 * Built in: execution-plan Phase 2.
 * Owns (future): users, user_profiles, user_consents.
 * Depends on (exported services only, ADR-004): audit.
 */
@Module({})
export class UsersModule {}

import { Module } from "@nestjs/common";

/**
 * Audit: Append-only audit trail of staff and security actions.
 *
 * Phase 3 (now): module boundary only. No routes, providers or table access yet.
 * Built in: execution-plan Phase 2.
 * Owns (future): audit_logs (append-only).
 * Depends on (exported services only, ADR-004): none.
 */
@Module({})
export class AuditModule {}

import { Module } from "@nestjs/common";

import { AuditController } from "./audit.controller.js";
import { AuditService } from "./audit.service.js";

/**
 * Audit: append-only trail of staff and security actions (ADR-007 §6).
 *
 * Phase 4 (now): `admin_audit_logs` (append-only by trigger), AuditService.record() used by auth, users
 *   and rbac inside their transactions, and a paged read endpoint (`audit.read`).
 * Later (Phase 10, ADM-20): search, export and retention.
 * Owns: admin_audit_logs. The website's legacy `audit_log` table is untouched.
 * Depends on: nothing (bottom of the module graph).
 */
@Module({ controllers: [AuditController], providers: [AuditService], exports: [AuditService] })
export class AuditModule {}

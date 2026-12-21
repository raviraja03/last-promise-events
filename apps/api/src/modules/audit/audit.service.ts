import { Injectable } from "@nestjs/common";

import type { RequestContext } from "../../common/auth/index.js";
import { Prisma, PrismaService, type PrismaTx } from "../../infrastructure/prisma/index.js";
import { SecurityService } from "../../infrastructure/security/index.js";

export interface AuditEntry {
  readonly action: string;
  readonly targetType: string;
  readonly targetId?: string | null;
  readonly permissionKey?: string | null;
  readonly before?: unknown;
  readonly after?: unknown;
  readonly reason?: string | null;
  readonly outcome?: "SUCCESS" | "DENIED" | "FAILURE";
  /** Overrides the context's actor (e.g. a login, where the actor is the account signing in). */
  readonly actorStaffId?: string | null;
}

/** Keys whose values never reach the audit trail (ADR-007 §6: sensitive fields redacted). */
const REDACTED_KEYS = /password|secret|token|hash|code|cipher/i;

function redact(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map(redact);
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "bigint") return value.toString();
  if (typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, entry]) => [
        key,
        REDACTED_KEYS.test(key) ? "[redacted]" : redact(entry),
      ]),
    );
  }
  return value;
}

/**
 * Append-only admin audit trail (ADR-007 §6). Pass the caller's transaction so the record commits or
 * rolls back with the change it describes. The table rejects UPDATE and DELETE at the database level.
 */
@Injectable()
export class AuditService {
  private readonly prisma: PrismaService;
  private readonly security: SecurityService;

  constructor(prisma: PrismaService, security: SecurityService) {
    this.prisma = prisma;
    this.security = security;
  }

  async record(context: RequestContext, entry: AuditEntry, tx?: PrismaTx): Promise<void> {
    const db = tx ?? this.prisma.client;
    const json = (value: unknown) =>
      value === undefined
        ? undefined
        : value === null
          ? Prisma.JsonNull
          : (redact(value) as Prisma.InputJsonValue);
    await db.adminAuditLog.create({
      data: {
        actorStaffId: entry.actorStaffId !== undefined ? entry.actorStaffId : (context.actorId ?? null),
        actorRoleKeys: [...context.actorRoleKeys],
        action: entry.action,
        permissionKey: entry.permissionKey ?? null,
        targetType: entry.targetType,
        targetId: entry.targetId ?? null,
        before: json(entry.before),
        after: json(entry.after),
        reason: entry.reason ?? null,
        outcome: entry.outcome ?? "SUCCESS",
        requestId: context.requestId.slice(0, 128),
        ipHash: this.security.hashIp(context.ip),
        userAgent: context.userAgent ?? null,
      },
    });
  }

  /** One record's history, newest first (for "audit history" panels; the full log needs audit.read). */
  async listForTarget(targetType: string, targetId: string, limit = 100) {
    const rows = await this.prisma.client.adminAuditLog.findMany({
      where: { targetType, targetId, outcome: "SUCCESS" },
      orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
      take: limit,
    });
    return rows.map((row) => ({
      id: row.id.toString(),
      occurredAt: row.occurredAt,
      actorStaffId: row.actorStaffId,
      action: row.action,
      permissionKey: row.permissionKey,
      before: row.before,
      after: row.after,
      reason: row.reason,
    }));
  }
}

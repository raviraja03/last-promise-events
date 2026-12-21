import { Controller, Get, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { z } from "zod";

import { ApiResult } from "../../common/http/envelope.js";
import { pageMeta, pageQuerySchema, pageWindow } from "../../common/pagination/index.js";
import { PrismaService } from "../../infrastructure/prisma/index.js";
import { RequirePermission } from "../../common/auth/index.js";

const auditQuerySchema = pageQuerySchema.extend({
  actorStaffId: z.uuid().optional(),
  targetType: z.string().trim().max(40).optional(),
  targetId: z.string().trim().max(64).optional(),
  action: z.string().trim().max(80).optional(),
  outcome: z.enum(["SUCCESS", "DENIED", "FAILURE"]).optional(),
});

@ApiTags("audit")
@ApiBearerAuth("session")
@Controller({ path: "admin/audit-logs", version: "1" })
export class AuditController {
  private readonly prisma: PrismaService;

  constructor(prisma: PrismaService) {
    this.prisma = prisma;
  }

  @Get()
  @RequirePermission("audit.read")
  @ApiOperation({ summary: "List admin audit entries, newest first" })
  async list(@Query({ schema: auditQuerySchema }) query: z.output<typeof auditQuerySchema>) {
    const where = {
      ...(query.actorStaffId ? { actorStaffId: query.actorStaffId } : {}),
      ...(query.targetType ? { targetType: query.targetType } : {}),
      ...(query.targetId ? { targetId: query.targetId } : {}),
      ...(query.action ? { action: query.action } : {}),
      ...(query.outcome ? { outcome: query.outcome } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.client.adminAuditLog.findMany({
        where,
        orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
        ...pageWindow(query),
      }),
      this.prisma.client.adminAuditLog.count({ where }),
    ]);
    const items = rows.map((row) => ({ ...row, id: row.id.toString() }));
    return new ApiResult(items, pageMeta(query, total));
  }
}

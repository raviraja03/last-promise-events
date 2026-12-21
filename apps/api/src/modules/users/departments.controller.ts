import { Body, Controller, Get, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { z } from "zod";

import { Ctx, type RequestContext, RequirePermission } from "../../common/auth/index.js";
import { ApiException } from "../../common/http/api-exception.js";
import { ErrorCode } from "../../common/http/error-codes.js";
import { PrismaService } from "../../infrastructure/prisma/index.js";
import { AuditService } from "../audit/index.js";
import { reasonSchema } from "../rbac/index.js";

const createSchema = z.object({
  key: z
    .string()
    .trim()
    .regex(/^[a-z][a-z0-9_]{1,59}$/, "Use lower-case letters, digits and underscores"),
  name: z.string().trim().min(2).max(120),
  reason: reasonSchema,
});

@ApiTags("staff")
@ApiBearerAuth("session")
@Controller({ path: "admin/departments", version: "1" })
export class DepartmentsController {
  private readonly prisma: PrismaService;
  private readonly audit: AuditService;

  constructor(prisma: PrismaService, audit: AuditService) {
    this.prisma = prisma;
    this.audit = audit;
  }

  @Get()
  @RequirePermission("rbac.users.read")
  @ApiOperation({ summary: "List staff departments" })
  list() {
    return this.prisma.client.staffDepartment.findMany({ orderBy: { name: "asc" } });
  }

  @Post()
  @RequirePermission("rbac.departments.manage")
  @ApiOperation({ summary: "Create a staff department" })
  create(
    @Ctx() context: RequestContext,
    @Body({ schema: createSchema }) body: z.output<typeof createSchema>,
  ) {
    return this.prisma.client.$transaction(async (tx) => {
      if (await tx.staffDepartment.findUnique({ where: { key: body.key } })) {
        throw new ApiException(ErrorCode.ALREADY_EXISTS, {
          message: "A department with this key already exists.",
        });
      }
      const department = await tx.staffDepartment.create({ data: { key: body.key, name: body.name } });
      await this.audit.record(
        context,
        {
          action: "department.created",
          targetType: "department",
          targetId: department.id,
          permissionKey: "rbac.departments.manage",
          after: department,
          reason: body.reason,
        },
        tx,
      );
      return department;
    });
  }
}

import { Body, Controller, Get, Module, Post, Query } from "@nestjs/common";
import { z } from "zod";

import { ApiResult } from "../../src/common/http/envelope.js";
import { enumListFilter, pageMeta, pageQuerySchema, sortSchema } from "../../src/common/pagination/index.js";
import {
  CurrentPrincipal,
  type Principal,
  Public,
  RequirePermission,
  SelfService,
} from "../../src/common/auth/index.js";

export const echoSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters"),
  email: z.email("Enter a valid email"),
  guests: z.coerce.number().int().min(1).max(500),
  tags: z.array(z.string().min(1)).max(3).default([]),
});

export const listQuerySchema = pageQuerySchema.extend({
  sort: sortSchema(["createdAt", "name"], "-createdAt"),
  status: enumListFilter(["OPEN", "WON", "LOST"]),
});

/** Test-only routes that exercise the global pipeline. Never registered by main.ts. */
@Controller({ path: "probe", version: "1" })
export class ProbeController {
  @Public()
  @Post("echo")
  echo(@Body({ schema: echoSchema }) body: z.output<typeof echoSchema>) {
    return body;
  }

  @Public()
  @Get("list")
  list(@Query({ schema: listQuerySchema }) query: z.output<typeof listQuerySchema>) {
    return new ApiResult({ query }, pageMeta(query, 45));
  }

  @RequirePermission("probe.read")
  @Get("secure")
  secure(@CurrentPrincipal() principal: Principal) {
    return { id: principal.id };
  }

  @SelfService()
  @Get("self")
  self(@CurrentPrincipal() principal: Principal) {
    return { id: principal.id };
  }

  @Get("undecorated")
  undecorated() {
    return { reached: true };
  }

  @Public()
  @Get("boom")
  boom(): never {
    throw new Error("connect ECONNREFUSED postgres://admin:hunter2@db.internal:5432");
  }

  @Public()
  @Get("throttled")
  throttled() {
    return { ok: true };
  }
}

@Module({ controllers: [ProbeController] })
export class ProbeModule {}

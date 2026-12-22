import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, Req } from "@nestjs/common";
import { ApiBearerAuth, ApiExcludeController, ApiOperation, ApiTags } from "@nestjs/swagger";
import { SkipThrottle } from "@nestjs/throttler";
import type { Request } from "express";
import { z } from "zod";

import {
  Ctx,
  CurrentPrincipal,
  type Principal,
  Public,
  type RequestContext,
  RequirePermission,
} from "../../common/auth/index.js";
import { ApiException, ApiResult, ErrorCode } from "../../common/http/index.js";
import { enumListFilter, pageMeta, pageQuerySchema, searchSchema } from "../../common/pagination/index.js";
import { APP_CONFIG, type AppConfig } from "../../config/index.js";
import { FAKE_SIGNATURE_HEADER, FakePaymentProvider } from "./fake-gateway.provider.js";
import { PaymentsAdminService } from "./payments-admin.service.js";
import { PaymentsService } from "./payments.service.js";

/** Webhook routes whose exact raw bytes are kept for signature checks (app.setup.ts). */
export const PAYMENT_WEBHOOK_PATHS: readonly string[] = ["/api/v1/webhooks/fake-gateway"];

/** The raw request body, kept by the JSON parser for the webhook routes only. */
type RawBodyRequest = Request & { rawBody?: Buffer };

const idParam = z.object({ id: z.uuid() });
const paymentList = pageQuerySchema.extend({
  q: searchSchema,
  status: enumListFilter(["CREATED", "CAPTURED"]),
});
const eventList = pageQuerySchema.extend({
  outcome: enumListFilter(["APPLIED", "IGNORED", "ISSUE", "FAILED"]),
  providerOrderId: z.string().trim().min(1).max(64).optional(),
});
const issueList = pageQuerySchema.extend({
  status: enumListFilter(["OPEN", "RESOLVED"]),
  kind: enumListFilter([
    "AMOUNT_MISMATCH",
    "UNFULFILLABLE_CAPTURE",
    "CAPTURE_ON_CLOSED_ORDER",
    "UNKNOWN_PROVIDER_ORDER",
  ]),
});
const resolveSchema = z.object({
  resolution: z.string().trim().min(5).max(1000),
  version: z.number().int().min(1),
});

@ApiTags("payments")
@ApiBearerAuth("session")
@Controller({ path: "admin/payments", version: "1" })
export class PaymentsController {
  private readonly admin: PaymentsAdminService;

  constructor(admin: PaymentsAdminService) {
    this.admin = admin;
  }

  @Get()
  @RequirePermission("payments.read")
  @ApiOperation({ summary: "Gateway payments, newest first (search booking reference or gateway IDs)" })
  async list(@Query({ schema: paymentList }) query: z.output<typeof paymentList>) {
    const { items, total } = await this.admin.list(query);
    return new ApiResult(items, pageMeta(query, total));
  }

  @Get("events")
  @RequirePermission("payments.read")
  @ApiOperation({ summary: "The verified gateway event log (each event stored once, with its outcome)" })
  async events(@Query({ schema: eventList }) query: z.output<typeof eventList>) {
    const { items, total } = await this.admin.events(query);
    return new ApiResult(items, pageMeta(query, total));
  }

  @Get("reconciliation/issues")
  @RequirePermission("payments.read")
  @ApiOperation({ summary: "Differences between the gateway and our records, for finance to resolve" })
  async issues(@Query({ schema: issueList }) query: z.output<typeof issueList>) {
    const { items, total } = await this.admin.issues(query);
    return new ApiResult(items, pageMeta(query, total));
  }

  @Post("reconciliation/run")
  @HttpCode(200)
  @RequirePermission("payments.reconcile")
  @ApiOperation({
    summary: "Ask the gateway about unpaid gateway orders and apply any payment webhooks missed",
  })
  reconcile(@Ctx() context: RequestContext) {
    return this.admin.reconcile(context);
  }

  @Post("reconciliation/issues/:id/resolve")
  @HttpCode(200)
  @RequirePermission("payments.reconcile")
  @ApiOperation({ summary: "Resolve an issue with a note of what was done (send the version you saw)" })
  resolve(
    @CurrentPrincipal() principal: Principal,
    @Ctx() context: RequestContext,
    @Param({ schema: idParam }) params: z.output<typeof idParam>,
    @Body({ schema: resolveSchema }) body: z.output<typeof resolveSchema>,
  ) {
    return this.admin.resolveIssue(principal, context, params.id, body);
  }

  @Get(":id")
  @RequirePermission("payments.read")
  @ApiOperation({ summary: "A payment with its attempts, gateway events and reconciliation issues" })
  detail(@Param({ schema: idParam }) params: z.output<typeof idParam>) {
    return this.admin.detail(params.id);
  }
}

@ApiTags("payments")
@Public()
@SkipThrottle()
@Controller({ path: "webhooks", version: "1" })
export class PaymentWebhooksController {
  private readonly payments: PaymentsService;

  constructor(payments: PaymentsService) {
    this.payments = payments;
  }

  @Post("fake-gateway")
  @HttpCode(200)
  @ApiOperation({
    summary: "Fake-gateway webhook: signature-checked over the raw body, stored once, applied idempotently",
  })
  async fakeGateway(@Ctx() context: RequestContext, @Req() req: RawBodyRequest) {
    const header = req.headers[FAKE_SIGNATURE_HEADER];
    const result = await this.payments.handleWebhook(
      context,
      req.rawBody,
      typeof header === "string" ? header : undefined,
    );
    return { received: true, duplicate: result.duplicate, outcome: result.outcome };
  }
}

const simulateSchema = z.object({
  outcome: z.enum(["captured", "failed"]),
  /** Defaults to the order amount; set it to test an amount mismatch. */
  amountMinor: z.number().int().min(0).max(999_999_999_999).optional(),
  method: z.enum(["card", "upi", "netbanking", "wallet"]).optional(),
  /** false: the gateway records the payment but its webhook is "lost" (for reconciliation). */
  deliver: z.boolean().optional(),
});
const providerOrderParam = z.object({ providerOrderId: z.string().regex(/^fake_order_[A-Za-z0-9_-]{12}$/) });

/**
 * DEVELOPMENT AND STAGING ONLY: stands in for the gateway's hosted checkout page. It plays the buyer's
 * payment on the fake gateway and delivers the signed webhook through the real webhook path. Answers 404
 * in production or with any other gateway; production refuses the fake gateway at startup anyway.
 * Staging (APP_ENV=staging, D30) keeps it as the gateway's test mode.
 */
@ApiExcludeController()
@Public()
@Controller({ path: "dev/fake-gateway", version: "1" })
export class FakeGatewayDevController {
  private readonly config: AppConfig;
  private readonly fake: FakePaymentProvider;
  private readonly payments: PaymentsService;

  constructor(@Inject(APP_CONFIG) config: AppConfig, fake: FakePaymentProvider, payments: PaymentsService) {
    this.config = config;
    this.fake = fake;
    this.payments = payments;
  }

  @Post("orders/:providerOrderId/pay")
  @HttpCode(200)
  async pay(
    @Ctx() context: RequestContext,
    @Param({ schema: providerOrderParam }) params: z.output<typeof providerOrderParam>,
    @Body({ schema: simulateSchema }) body: z.output<typeof simulateSchema>,
  ) {
    if ((this.config.isProduction && !this.config.isStaging) || this.config.payments.provider !== "fake")
      throw new ApiException(ErrorCode.NOT_FOUND);
    const simulated = this.fake.simulatePayment(params.providerOrderId, body);
    if (!simulated) throw new ApiException(ErrorCode.NOT_FOUND);
    if (body.deliver === false) return { providerPaymentId: simulated.providerPaymentId, delivered: false };
    const result = await this.payments.handleWebhook(
      context,
      Buffer.from(simulated.body),
      simulated.signature,
    );
    return { providerPaymentId: simulated.providerPaymentId, delivered: true, outcome: result.outcome };
  }
}

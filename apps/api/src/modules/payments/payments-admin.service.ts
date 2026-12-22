import { Inject, Injectable } from "@nestjs/common";

import type { Principal, RequestContext } from "../../common/auth/index.js";
import { ApiException, ErrorCode, staleVersion } from "../../common/http/index.js";
import { type PageQuery, pageWindow } from "../../common/pagination/index.js";
import { type Prisma, PrismaService } from "../../infrastructure/prisma/index.js";
import { AuditService } from "../audit/index.js";
import { StaffAccountsService } from "../users/index.js";
import { PAYMENT_PROVIDER, type PaymentProvider } from "./payment-provider.js";
import { attemptView, paymentView, PaymentsService } from "./payments.service.js";

export interface PaymentListQuery extends PageQuery {
  q?: string;
  status?: string[];
}
export interface EventListQuery extends PageQuery {
  outcome?: string[];
  providerOrderId?: string;
}
export interface IssueListQuery extends PageQuery {
  status?: string[];
  kind?: string[];
}

/** Reconciliation looks at gateway orders still awaiting payment, oldest first, this many per run. */
const RECONCILE_BATCH = 200;

function eventView(row: Prisma.PaymentEventGetPayload<object>) {
  return {
    id: row.id,
    provider: row.provider,
    providerEventId: row.providerEventId,
    eventType: row.eventType,
    source: row.source,
    providerOrderId: row.providerOrderId,
    payload: row.payload,
    outcome: row.outcome,
    note: row.note,
    attempts: row.attempts,
    receivedAt: row.receivedAt,
    processedAt: row.processedAt,
  };
}

/**
 * Finance views of payments (payments.read) and reconciliation (payments.reconcile), D25. GLOBAL only:
 * payment records are not split by city or event. Read-only except resolving issues and running
 * reconciliation, which feeds missed gateway payments through the same path as webhooks.
 */
@Injectable()
export class PaymentsAdminService {
  private readonly prisma: PrismaService;
  private readonly payments: PaymentsService;
  private readonly provider: PaymentProvider;
  private readonly audit: AuditService;
  private readonly staff: StaffAccountsService;

  constructor(
    prisma: PrismaService,
    payments: PaymentsService,
    @Inject(PAYMENT_PROVIDER) provider: PaymentProvider,
    audit: AuditService,
    staff: StaffAccountsService,
  ) {
    this.prisma = prisma;
    this.payments = payments;
    this.provider = provider;
    this.audit = audit;
    this.staff = staff;
  }

  async list(query: PaymentListQuery) {
    const where: Prisma.PaymentWhereInput = {
      AND: [
        query.status ? { status: { in: query.status } } : {},
        query.q
          ? {
              OR: [
                { orderReference: { contains: query.q, mode: "insensitive" } },
                { providerOrderId: { contains: query.q } },
                { providerPaymentId: { contains: query.q } },
              ],
            }
          : {},
      ],
    };
    const [rows, total] = await Promise.all([
      this.prisma.client.payment.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        ...pageWindow(query),
      }),
      this.prisma.client.payment.count({ where }),
    ]);
    // Attempts are counted for this page only. Prisma's _count include aggregated every attempt in the
    // database on each request (D29, measured in the Phase 11 performance report).
    const counts = rows.length
      ? await this.prisma.client.paymentAttempt.groupBy({
          by: ["paymentId"],
          where: { paymentId: { in: rows.map((row) => row.id) } },
          _count: { _all: true },
        })
      : [];
    const attemptsOf = new Map(counts.map((entry) => [entry.paymentId, entry._count._all]));
    return {
      items: rows.map((row) => ({ ...paymentView(row), attemptCount: attemptsOf.get(row.id) ?? 0 })),
      total,
    };
  }

  async detail(id: string) {
    const row = await this.prisma.client.payment.findUnique({
      where: { id },
      include: { attempts: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] } },
    });
    if (!row) throw new ApiException(ErrorCode.NOT_FOUND);
    const [events, issues] = await Promise.all([
      this.prisma.client.paymentEvent.findMany({
        where: { providerOrderId: row.providerOrderId },
        orderBy: [{ receivedAt: "asc" }, { id: "asc" }],
        take: 200,
      }),
      this.prisma.client.reconciliationIssue.findMany({
        where: { OR: [{ paymentId: row.id }, { providerOrderId: row.providerOrderId }] },
        orderBy: [{ detectedAt: "desc" }],
      }),
    ]);
    return {
      ...paymentView(row),
      attempts: row.attempts.map(attemptView),
      events: events.map(eventView),
      issues: await this.issueViews(issues),
    };
  }

  async events(query: EventListQuery) {
    const where: Prisma.PaymentEventWhereInput = {
      AND: [
        query.outcome ? { outcome: { in: query.outcome } } : {},
        query.providerOrderId ? { providerOrderId: query.providerOrderId } : {},
      ],
    };
    const [rows, total] = await Promise.all([
      this.prisma.client.paymentEvent.findMany({
        where,
        orderBy: [{ receivedAt: "desc" }, { id: "desc" }],
        ...pageWindow(query),
      }),
      this.prisma.client.paymentEvent.count({ where }),
    ]);
    return { items: rows.map(eventView), total };
  }

  private async issueViews(rows: Prisma.ReconciliationIssueGetPayload<object>[]) {
    const names = await this.staff.namesOf(rows.map((row) => row.resolvedById));
    return rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      status: row.status,
      provider: row.provider,
      paymentId: row.paymentId,
      orderReference: row.orderReference,
      providerOrderId: row.providerOrderId,
      providerPaymentId: row.providerPaymentId,
      amountMinor: row.amountMinor === null ? null : Number(row.amountMinor),
      detail: row.detail,
      detectedAt: row.detectedAt,
      resolvedAt: row.resolvedAt,
      resolvedBy: row.resolvedById
        ? { id: row.resolvedById, fullName: names.get(row.resolvedById) ?? null }
        : null,
      resolution: row.resolution,
      version: row.version,
    }));
  }

  async issues(query: IssueListQuery) {
    const where: Prisma.ReconciliationIssueWhereInput = {
      AND: [
        query.status ? { status: { in: query.status } } : {},
        query.kind ? { kind: { in: query.kind } } : {},
      ],
    };
    const [rows, total] = await Promise.all([
      this.prisma.client.reconciliationIssue.findMany({
        where,
        orderBy: [{ detectedAt: "desc" }, { id: "desc" }],
        ...pageWindow(query),
      }),
      this.prisma.client.reconciliationIssue.count({ where }),
    ]);
    return { items: await this.issueViews(rows), total };
  }

  async resolveIssue(
    principal: Principal,
    context: RequestContext,
    id: string,
    input: { resolution: string; version: number },
  ) {
    await this.prisma.client.$transaction(async (tx) => {
      const before = await tx.reconciliationIssue.findUnique({ where: { id } });
      if (!before) throw new ApiException(ErrorCode.NOT_FOUND);
      if (before.status !== "OPEN") {
        throw new ApiException(ErrorCode.INVALID_TRANSITION, { message: "This issue is already resolved." });
      }
      const { count } = await tx.reconciliationIssue.updateMany({
        where: { id, version: input.version, status: "OPEN" },
        data: {
          status: "RESOLVED",
          resolvedAt: new Date(),
          resolvedById: principal.id,
          resolution: input.resolution,
          version: { increment: 1 },
        },
      });
      if (count === 0) throw staleVersion();
      await this.audit.record(
        context,
        {
          action: "reconciliation.issue_resolved",
          targetType: "reconciliation_issue",
          targetId: id,
          permissionKey: "payments.reconcile",
          before: { status: before.status, kind: before.kind },
          after: { status: "RESOLVED" },
          reason: input.resolution,
        },
        tx,
      );
    });
    const [row] = await this.issueViews([
      await this.prisma.client.reconciliationIssue.findUniqueOrThrow({ where: { id } }),
    ]);
    return row;
  }

  /**
   * Asks the gateway about every gateway order still awaiting payment and applies any payment the
   * webhooks missed, through the same idempotent path (source RECONCILIATION). Safe to run repeatedly.
   */
  async reconcile(context: RequestContext) {
    const pending = await this.prisma.client.payment.findMany({
      where: { status: "CREATED" },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: RECONCILE_BATCH,
    });
    let applied = 0;
    let issues = 0;
    let unreachable = 0;
    for (const payment of pending) {
      const remote = await this.provider.fetchOrderPayments(payment.providerOrderId);
      if (remote === null) {
        unreachable += 1;
        continue;
      }
      const known = new Map(
        (
          await this.prisma.client.paymentAttempt.findMany({
            where: { paymentId: payment.id },
            select: { providerPaymentId: true, status: true },
          })
        ).map((attempt) => [attempt.providerPaymentId, attempt.status]),
      );
      for (const gatewayPayment of remote) {
        const wanted =
          gatewayPayment.status === "captured"
            ? "CAPTURED"
            : gatewayPayment.status === "failed"
              ? "FAILED"
              : null;
        if (!wanted || known.get(gatewayPayment.providerPaymentId) === wanted) continue;
        const result = await this.payments.apply(
          context,
          {
            id: `recon:${gatewayPayment.providerPaymentId}:${gatewayPayment.status}`,
            type: wanted === "CAPTURED" ? "payment.captured" : "payment.failed",
            providerOrderId: payment.providerOrderId,
            providerPaymentId: gatewayPayment.providerPaymentId,
            amountMinor: gatewayPayment.amountMinor,
            currency: gatewayPayment.currency,
            method: gatewayPayment.method,
            errorCode: gatewayPayment.errorCode,
            errorDescription: gatewayPayment.errorDescription,
          },
          "RECONCILIATION",
        );
        if (result.outcome === "APPLIED") applied += 1;
        if (result.outcome === "ISSUE") issues += 1;
      }
    }
    const summary = { checked: pending.length, applied, issues, unreachable, provider: this.provider.name };
    await this.audit.record(context, {
      action: "reconciliation.run",
      targetType: "payment",
      permissionKey: "payments.reconcile",
      after: summary,
    });
    return summary;
  }
}

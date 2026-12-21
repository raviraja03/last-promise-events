import { Module } from "@nestjs/common";

import { AuditModule } from "../audit/index.js";
import { NotificationsModule } from "../notifications/index.js";
import { UsersModule } from "../users/index.js";
import { FakePaymentProvider } from "./fake-gateway.provider.js";
import { PaymentOutcomes } from "./payment-outcomes.js";
import { PAYMENT_PROVIDER } from "./payment-provider.js";
import {
  FakeGatewayDevController,
  PaymentsController,
  PaymentWebhooksController,
} from "./payments.controller.js";
import { PaymentsAdminService } from "./payments-admin.service.js";
import { PaymentsService } from "./payments.service.js";

/**
 * Payments: gateway payments, signature-verified webhooks, the event ledger and reconciliation
 * (ADR-008; Phase 7, D25). Only the fake gateway exists until the gateway is approved (D6); refunds wait
 * for the refund policy (D11).
 * Owns: payments, payment_attempts, payment_events, reconciliation_issues.
 * Depends on: audit, users. Bookings depend on payments (PaymentOutcomes), never the other way round.
 */
@Module({
  imports: [AuditModule, NotificationsModule, UsersModule],
  controllers: [PaymentsController, PaymentWebhooksController, FakeGatewayDevController],
  providers: [
    FakePaymentProvider,
    { provide: PAYMENT_PROVIDER, useExisting: FakePaymentProvider },
    PaymentOutcomes,
    PaymentsService,
    PaymentsAdminService,
  ],
  exports: [PaymentsService, PaymentOutcomes],
})
export class PaymentsModule {}

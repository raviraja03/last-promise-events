import { Module } from "@nestjs/common";

/**
 * Payments: Gateway payments, signature-verified webhooks, the ledger, refunds and reconciliation (ADR-008).
 *
 * Phase 3 (now): module boundary only. No routes, providers or table access yet.
 * Built in: execution-plan Phase 5.
 * Owns (future): payments, payment_events, transaction_ledger, reconciliation_issues, refunds.
 * Depends on (exported services only, ADR-004): bookings (via domain events).
 */
@Module({})
export class PaymentsModule {}

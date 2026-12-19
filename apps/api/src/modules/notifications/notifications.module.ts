import { Module } from "@nestjs/common";

/**
 * Notifications: Templates, jobs and deliveries for email, push and SMS (no WhatsApp in R1). The marketplace `notifications` inbox table is untouched.
 *
 * Phase 3 (now): module boundary only. No routes, providers or table access yet.
 * Built in: execution-plan Phase 2, 9.
 * Owns (future): notification_templates, notification_jobs, notification_deliveries, push_devices (existing), notification_preferences.
 * Depends on (exported services only, ADR-004): users.
 */
@Module({})
export class NotificationsModule {}

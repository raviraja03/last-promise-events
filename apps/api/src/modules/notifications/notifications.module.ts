import { Module } from "@nestjs/common";

import { AuditModule } from "../audit/index.js";
import { UsersModule } from "../users/index.js";
import { ChannelProviders, EmailChannelProvider } from "./channel-providers.js";
import { NotificationAttachments } from "./notification-attachments.js";
import { NotificationDispatcher } from "./notification-dispatcher.js";
import { NotificationsController } from "./notifications.controller.js";
import { NotificationsService } from "./notifications.service.js";
import { TemplateStore } from "./template-store.js";

/**
 * Notifications (Phase 9, D27): the template catalogue, the queue and its dispatcher, channel providers
 * (e-mail through SMTP or the development outbox; SMS and push are fakes until DLT registration and the
 * mobile app), delivery logs, retries and monitoring. No WhatsApp in R1.
 *
 * Owns: notification_templates, notification_messages, notification_attempts. The marketplace's
 * `notifications` inbox and `push_devices` tables are untouched (customer track).
 * Depends on (exported services only, ADR-004): audit, users. Business modules (bookings, payments,
 * tickets, support) call it; it never imports them. Attachments are resolved through
 * `NotificationAttachments`, where their owners register.
 */
@Module({
  imports: [AuditModule, UsersModule],
  controllers: [NotificationsController],
  providers: [
    EmailChannelProvider,
    ChannelProviders,
    NotificationAttachments,
    TemplateStore,
    NotificationDispatcher,
    NotificationsService,
  ],
  exports: [NotificationsService, NotificationAttachments, NotificationDispatcher, ChannelProviders],
})
export class NotificationsModule {}

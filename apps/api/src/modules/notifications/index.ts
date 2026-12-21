// Public API of the notifications module. Other modules import from here only (ADR-004).
export { ChannelProviders, DeliveryError, type FakeSent } from "./channel-providers.js";
export { BullmqQueue, InProcessQueue, jobOptions, type QueueLike } from "./delivery-queue.js";
export { CATALOG, type Channel, CHANNELS, MESSAGE_STATUSES } from "./notification-catalog.js";
export { type AttachmentSpec, NotificationAttachments } from "./notification-attachments.js";
export { NotificationDispatcher } from "./notification-dispatcher.js";
export { NotificationsModule } from "./notifications.module.js";
export { NotificationsService, type NotifyInput, type Recipients } from "./notifications.service.js";
export { maskRecipient, render, retryDelaySeconds, validateTemplate } from "./template-render.js";

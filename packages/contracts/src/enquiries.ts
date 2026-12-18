import { z } from 'zod';

import type { EventView } from './events';

export const enquiryStatuses = ['NEW', 'VIEWED', 'RESPONDED', 'QUOTED', 'BOOKED', 'DECLINED', 'WITHDRAWN', 'CLOSED'] as const;
export type EnquiryStatus = (typeof enquiryStatuses)[number];

export const createEnquirySchema = z.strictObject({
  businessId: z.uuid(),
  eventId: z.uuid(),
  vendorServiceId: z.uuid().optional(),
  message: z.string().trim().min(10, 'Tell the vendor a little about what you need (at least 10 characters).').max(5000),
});
export type CreateEnquiryInput = z.input<typeof createEnquirySchema>;

export const reasonSchema = z.strictObject({ reason: z.string().trim().max(2000).optional() });
export const requiredReasonSchema = z.strictObject({ reason: z.string().trim().min(3, 'Please give a reason.').max(2000) });

export type EnquiryView = {
  id: string;
  reference: string;
  status: EnquiryStatus;
  message: string;
  declinedReason: string | null;
  createdAt: string;
  updatedAt: string;
  conversationId: string | null;
  business: { id: string; slug: string; displayName: string; logoUrl: string | null };
  consumer: { firstName: string; email: string | null; phone: string | null };
  event: Pick<EventView, 'id' | 'title' | 'eventType' | 'eventDate' | 'dateFlexible' | 'city' | 'location' | 'expectedGuests' | 'budgetRange'>;
  service: { id: string; title: string } | null;
  quotations: { id: string; reference: string; version: number; status: string; total: { amountMinor: number; currency: string } }[];
  /** The booking made from an accepted quotation, if any. */
  booking: { id: string; status: string } | null;
};

export const sendMessageSchema = z.strictObject({ body: z.string().trim().min(1, 'Write a message.').max(4000) });

export type ConversationView = {
  id: string;
  enquiryId: string;
  enquiryReference: string;
  business: { id: string; displayName: string; logoUrl: string | null };
  consumerFirstName: string;
  eventTitle: string;
  lastMessage: { body: string; createdAt: string; senderSide: 'CONSUMER' | 'BUSINESS' | 'SYSTEM' } | null;
  lastMessageAt: string;
  unreadCount: number;
};

export type MessageView = {
  id: string;
  body: string;
  senderSide: 'CONSUMER' | 'BUSINESS' | 'SYSTEM';
  senderName: string;
  mine: boolean;
  createdAt: string;
};

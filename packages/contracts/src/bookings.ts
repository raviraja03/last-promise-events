import { z } from 'zod';

import type { Money } from './common';

export const bookingStatuses = ['PENDING_VENDOR_CONFIRMATION', 'CONFIRMED', 'COMPLETED', 'CANCELLED_BY_CONSUMER', 'CANCELLED_BY_VENDOR'] as const;
export type BookingStatus = (typeof bookingStatuses)[number];

export const reviewInputSchema = z.strictObject({
  rating: z.number().int().min(1).max(5),
  title: z.string().trim().max(160).optional(),
  body: z.string().trim().max(3000).optional(),
});

export type BookingView = {
  id: string;
  reference: string;
  status: BookingStatus;
  serviceDate: string | null;
  total: Money;
  cancelledReason: string | null;
  createdAt: string;
  business: { id: string; slug: string; displayName: string };
  consumer: { firstName: string };
  event: { id: string; title: string; city: string };
  quotationId: string;
  conversationId: string | null;
  history: { toStatus: BookingStatus; fromStatus: BookingStatus | null; side: string; reason: string | null; createdAt: string }[];
  review: { rating: number; status: string } | null;
  canReview: boolean;
};

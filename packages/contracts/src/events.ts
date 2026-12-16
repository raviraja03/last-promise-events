import { z } from 'zod';

import { budgetRanges, fields, isoDateSchema } from './common';

export const eventStatuses = ['PLANNING', 'BOOKED', 'COMPLETED', 'CANCELLED'] as const;

export const eventInputSchema = z.strictObject({
  title: fields.trimmed(2, 160),
  eventType: fields.trimmed(2, 120),
  eventDate: isoDateSchema.optional(),
  dateFlexible: z.boolean().default(false),
  city: fields.trimmed(2, 120),
  location: fields.optionalText(180),
  expectedGuests: z.number().int().min(1).max(100000).optional(),
  budgetRange: z.enum(budgetRanges).optional(),
  notes: fields.optionalText(5000),
});

export const eventUpdateSchema = eventInputSchema.partial().extend({ status: z.enum(['PLANNING', 'CANCELLED']).optional() });

export type EventInput = z.input<typeof eventInputSchema>;

export type EventView = {
  id: string;
  title: string;
  eventType: string;
  eventDate: string | null;
  dateFlexible: boolean;
  city: string;
  location: string | null;
  expectedGuests: number | null;
  budgetRange: (typeof budgetRanges)[number] | null;
  notes: string | null;
  status: (typeof eventStatuses)[number];
  createdAt: string;
  counts: { enquiries: number; bookings: number };
};

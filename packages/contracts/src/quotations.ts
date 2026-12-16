import { z } from 'zod';

import { isoDateSchema, type Money } from './common';

export const quotationStatuses = ['DRAFT', 'SENT', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'WITHDRAWN', 'SUPERSEDED'] as const;
export type QuotationStatus = (typeof quotationStatuses)[number];

const rupeesToMinor = z.number().min(0).max(100_000_000).transform((rupees) => Math.round(rupees * 100));

export const quotationInputSchema = z.strictObject({
  enquiryId: z.uuid(),
  items: z
    .array(z.strictObject({
      description: z.string().trim().min(2).max(300),
      quantity: z.number().positive().max(100000),
      /** Unit price in rupees (₹); stored in paise. */
      unitPrice: rupeesToMinor,
    }))
    .min(1, 'Add at least one item.')
    .max(50),
  discount: rupeesToMinor.optional(),
  tax: rupeesToMinor.optional(),
  taxNote: z.string().trim().max(200).optional(),
  validUntil: isoDateSchema.optional(),
  terms: z.string().trim().max(5000).optional(),
});
export type QuotationInput = z.input<typeof quotationInputSchema>;

export type QuotationView = {
  id: string;
  reference: string;
  enquiryId: string;
  version: number;
  status: QuotationStatus;
  items: { id: string; description: string; quantity: number; unitPrice: Money; lineTotal: Money }[];
  subtotal: Money;
  discount: Money;
  tax: Money;
  total: Money;
  taxNote: string | null;
  validUntil: string | null;
  terms: string | null;
  sentAt: string | null;
  respondedAt: string | null;
  createdAt: string;
  business: { id: string; displayName: string };
  event: { id: string; title: string; eventDate: string | null };
  bookingId: string | null;
};

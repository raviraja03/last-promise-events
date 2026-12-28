import { z } from 'zod';

import { emailSchema, fields, isoDateSchema, phoneSchema } from './common';
import { priceUnits, pricingTypes, publishStatuses } from './catalog';

export const createBusinessSchema = z.strictObject({
  displayName: fields.trimmed(2, 160),
  primaryCategoryId: z.uuid(),
  city: fields.trimmed(2, 120),
  serviceAreas: z.array(z.string().trim().min(2).max(120)).max(20).default([]),
  description: fields.optionalText(5000),
  contactEmail: emailSchema.optional(),
  contactPhone: phoneSchema.optional(),
});
export type CreateBusinessInput = z.input<typeof createBusinessSchema>;

/** Only the fields sent are changed. `description`, `contactPhone` and `websiteUrl` are cleared with an empty string. */
export const updateBusinessSchema = createBusinessSchema.partial().extend({
  // Redeclared without the create-time default, which would erase the list when the field is omitted.
  serviceAreas: z.array(z.string().trim().min(2).max(120)).max(20).optional(),
  description: z.string().trim().max(5000).optional(),
  contactPhone: z.union([z.literal(''), phoneSchema]).optional(),
  websiteUrl: z.union([z.url({ protocol: /^https$/ }).max(300), z.literal('')]).optional(),
  logoMediaId: z.uuid().nullable().optional(),
  coverMediaId: z.uuid().nullable().optional(),
});

export type UpdateBusinessInput = z.input<typeof updateBusinessSchema>;

export const verificationDocumentTypes = ['GST_CERTIFICATE', 'PAN', 'BUSINESS_REGISTRATION', 'ID_PROOF', 'OTHER'] as const;
export const submitVerificationSchema = z.strictObject({
  documents: z.array(z.strictObject({ documentType: z.enum(verificationDocumentTypes), mediaId: z.uuid() })).min(1, 'Attach at least one document.').max(10),
  notes: z.string().trim().max(2000).optional(),
});

const rupees = z.number().min(0).max(100_000_000);
export const serviceInputSchema = z.strictObject({
  categoryId: z.uuid(),
  title: fields.trimmed(2, 160),
  description: fields.optionalText(5000),
  pricingType: z.enum(pricingTypes),
  /** Prices in rupees (₹). */
  priceMin: rupees.optional(),
  priceMax: rupees.optional(),
  priceUnit: z.enum(priceUnits).optional(),
  status: z.enum(publishStatuses).default('DRAFT'),
}).refine((v) => v.pricingType === 'ON_REQUEST' || v.priceMin !== undefined, { message: 'Enter a price.', path: ['priceMin'] })
  .refine((v) => v.pricingType !== 'RANGE' || (v.priceMax !== undefined && v.priceMax >= (v.priceMin ?? 0)), { message: 'Enter a maximum at least the minimum.', path: ['priceMax'] });
export type ServiceInput = z.input<typeof serviceInputSchema>;

export const portfolioInputSchema = z.strictObject({
  title: fields.trimmed(2, 160),
  description: fields.optionalText(5000),
  eventType: fields.optionalText(120),
  city: fields.optionalText(120),
  eventDate: isoDateSchema.optional(),
  status: z.enum(publishStatuses).default('DRAFT'),
  mediaIds: z.array(z.uuid()).max(30).default([]),
  rightsConfirmed: z.literal(true, { error: 'Confirm you have the right to publish these images.' }),
});
export type PortfolioInput = z.input<typeof portfolioInputSchema>;

export const availabilityBlockSchema = z.strictObject({
  startsOn: isoDateSchema,
  endsOn: isoDateSchema,
  kind: z.enum(['BLOCKED', 'TENTATIVE']),
  note: z.string().trim().max(300).optional(),
}).refine((v) => v.endsOn >= v.startsOn, { message: 'End date must be on or after the start date.', path: ['endsOn'] });

export const bookingActions = ['confirm', 'decline', 'complete', 'cancel'] as const;
export type BookingAction = (typeof bookingActions)[number];

export const reviewReplySchema = z.strictObject({ reply: z.string().trim().min(2).max(2000) });

export type BusinessView = {
  id: string;
  slug: string;
  displayName: string;
  description: string | null;
  primaryCategory: { id: string; slug: string; name: string };
  city: string;
  serviceAreas: string[];
  contactEmail: string | null;
  contactPhone: string | null;
  websiteUrl: string | null;
  logoUrl: string | null;
  coverUrl: string | null;
  status: 'DRAFT' | 'ACTIVE' | 'SUSPENDED' | 'ARCHIVED';
  verificationStatus: 'UNVERIFIED' | 'PENDING' | 'VERIFIED' | 'REJECTED' | 'RESUBMISSION_REQUIRED';
  listed: boolean;
  rating: { average: number | null; count: number };
  role: 'OWNER' | 'MANAGER' | 'STAFF';
};

export type DashboardView = {
  newLeads: number;
  openLeads: number;
  quotesAwaitingReply: number;
  pendingBookings: number;
  upcomingBookings: number;
  unreadMessages: number;
  rating: { average: number | null; count: number };
  checklist: { profile: boolean; services: boolean; portfolio: boolean; verification: string };
};

export type VerificationView = {
  status: BusinessView['verificationStatus'];
  latest: { id: string; status: string; notes: string | null; decisionReason: string | null; createdAt: string; reviewedAt: string | null; documents: { documentType: string; mediaId: string }[] } | null;
};

export type CalendarEntry = { id: string; kind: 'BOOKED' | 'BLOCKED' | 'TENTATIVE'; startsOn: string; endsOn: string; note: string | null; bookingId: string | null; label: string };
export type NotificationView = { id: string; type: string; title: string; body: string; data: Record<string, unknown> | null; readAt: string | null; createdAt: string };
export type UploadResponse = { mediaId: string; url: string };

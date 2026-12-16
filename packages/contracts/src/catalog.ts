import { z } from 'zod';

import type { Money } from './common';

export type Category = { id: string; slug: string; name: string };

export type VendorCard = {
  id: string;
  slug: string;
  displayName: string;
  city: string;
  category: Category;
  logoUrl: string | null;
  coverUrl: string | null;
  rating: { average: number | null; count: number };
  startingPrice: Money | null;
};

export const pricingTypes = ['FIXED', 'STARTING_FROM', 'RANGE', 'ON_REQUEST'] as const;
export const priceUnits = ['PER_EVENT', 'PER_DAY', 'PER_GUEST', 'PER_HOUR'] as const;
export const publishStatuses = ['DRAFT', 'PUBLISHED', 'ARCHIVED'] as const;

export type VendorServiceView = {
  id: string;
  categoryId: string;
  title: string;
  description: string | null;
  pricingType: (typeof pricingTypes)[number];
  priceMin: Money | null;
  priceMax: Money | null;
  priceUnit: (typeof priceUnits)[number] | null;
  status: (typeof publishStatuses)[number];
};

export type PortfolioItemView = {
  id: string;
  title: string;
  description: string | null;
  eventType: string | null;
  city: string | null;
  eventDate: string | null;
  status: (typeof publishStatuses)[number];
  media: { id: string; url: string; caption: string | null }[];
};

export type ReviewView = {
  id: string;
  rating: number;
  title: string | null;
  body: string | null;
  authorName: string;
  createdAt: string;
  vendorReply: string | null;
};

export type VendorDetail = VendorCard & {
  description: string | null;
  serviceAreas: string[];
  websiteUrl: string | null;
  /** Only present when the signed-in user has an enquiry with this vendor. */
  contact: { email: string | null; phone: string | null } | null;
  services: VendorServiceView[];
  portfolio: PortfolioItemView[];
  reviews: ReviewView[];
  saved: boolean;
};

export const vendorSearchSchema = z.object({
  q: z.string().trim().max(100).optional(),
  category: z.string().trim().max(80).optional(),
  city: z.string().trim().max(120).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().max(200).optional(),
});

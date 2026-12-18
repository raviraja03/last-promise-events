import "server-only";
import type { BookingView, EnquiryView, EventView, PortfolioItemView, QuotationView, ReviewView, VendorCard, VendorServiceView } from "@lp/contracts";
import type { Prisma } from "@/generated/prisma/client";
import { isoDate, money } from "@/server/http";
import { mediaPath } from "@/server/storage";

export const firstName = (fullName: string | null | undefined) => (fullName?.trim().split(/\s+/)[0] || "Guest");

// ── Vendors ──────────────────────────────────────────────────────────────────
export const vendorCardInclude = {
  primaryCategory: { select: { id: true, slug: true, name: true } },
  services: { where: { status: "PUBLISHED" }, select: { priceMinMinor: true, currency: true, pricingType: true } },
} satisfies Prisma.BusinessInclude;

type VendorCardRow = Prisma.BusinessGetPayload<{ include: typeof vendorCardInclude }>;

export function vendorCard(b: VendorCardRow): VendorCard {
  const prices = b.services.filter((s) => s.pricingType !== "ON_REQUEST" && s.priceMinMinor !== null).map((s) => Number(s.priceMinMinor));
  return {
    id: b.id,
    slug: b.slug,
    displayName: b.displayName,
    city: b.city,
    category: b.primaryCategory,
    logoUrl: mediaPath(b.logoMediaId),
    coverUrl: mediaPath(b.coverMediaId),
    rating: { average: b.ratingAvg === null ? null : Number(b.ratingAvg), count: b.ratingCount },
    startingPrice: prices.length ? money(Math.min(...prices)) : null,
  };
}

export function serviceView(s: Prisma.VendorServiceGetPayload<object>): VendorServiceView {
  return {
    id: s.id,
    categoryId: s.categoryId,
    title: s.title,
    description: s.description,
    pricingType: s.pricingType as VendorServiceView["pricingType"],
    priceMin: s.priceMinMinor === null ? null : money(s.priceMinMinor, s.currency),
    priceMax: s.priceMaxMinor === null ? null : money(s.priceMaxMinor, s.currency),
    priceUnit: s.priceUnit as VendorServiceView["priceUnit"],
    status: s.status as VendorServiceView["status"],
  };
}

export const portfolioInclude = { media: { orderBy: { sortOrder: "asc" } } } satisfies Prisma.PortfolioItemInclude;
export function portfolioView(p: Prisma.PortfolioItemGetPayload<{ include: typeof portfolioInclude }>): PortfolioItemView {
  return {
    id: p.id,
    title: p.title,
    description: p.description,
    eventType: p.eventType,
    city: p.city,
    eventDate: isoDate(p.eventDate),
    status: p.status as PortfolioItemView["status"],
    media: p.media.map((m) => ({ id: m.mediaId, url: mediaPath(m.mediaId)!, caption: m.caption })),
  };
}

export const reviewInclude = { author: { select: { profile: { select: { fullName: true } } } } } satisfies Prisma.ReviewInclude;
export function reviewView(r: Prisma.ReviewGetPayload<{ include: typeof reviewInclude }>): ReviewView {
  return { id: r.id, rating: r.rating, title: r.title, body: r.body, authorName: firstName(r.author.profile?.fullName), createdAt: r.createdAt.toISOString(), vendorReply: r.vendorReply };
}

// ── Events ───────────────────────────────────────────────────────────────────
export const eventInclude = { _count: { select: { enquiries: true, bookings: true } } } satisfies Prisma.EventInclude;
export function eventView(e: Prisma.EventGetPayload<{ include: typeof eventInclude }>): EventView {
  return {
    id: e.id,
    title: e.title,
    eventType: e.eventType,
    eventDate: isoDate(e.eventDate),
    dateFlexible: e.dateFlexible,
    city: e.city,
    location: e.location,
    expectedGuests: e.expectedGuests,
    budgetRange: e.budgetRange as EventView["budgetRange"],
    notes: e.notes,
    status: e.status as EventView["status"],
    createdAt: e.createdAt.toISOString(),
    counts: { enquiries: e._count.enquiries, bookings: e._count.bookings },
  };
}

// ── Enquiries ────────────────────────────────────────────────────────────────
export const enquiryInclude = {
  business: { select: { id: true, slug: true, displayName: true, logoMediaId: true } },
  consumer: { select: { email: true, phone: true, profile: { select: { fullName: true } } } },
  event: true,
  vendorService: { select: { id: true, title: true } },
  conversation: { select: { id: true } },
  quotations: { where: { status: { not: "DRAFT" } }, orderBy: { version: "desc" }, select: { id: true, reference: true, version: true, status: true, totalMinor: true, currency: true, booking: { select: { id: true, status: true } } } },
} satisfies Prisma.EnquiryInclude;

/** `forBusiness`: the vendor sees the consumer's contact details (shared by sending the enquiry) and draft quotations. */
export function enquiryView(e: Prisma.EnquiryGetPayload<{ include: typeof enquiryInclude }>, forBusiness: boolean): EnquiryView {
  return {
    id: e.id,
    reference: e.reference,
    status: e.status as EnquiryView["status"],
    message: e.message,
    declinedReason: e.declinedReason,
    createdAt: e.createdAt.toISOString(),
    updatedAt: e.updatedAt.toISOString(),
    conversationId: e.conversation?.id ?? null,
    business: { id: e.business.id, slug: e.business.slug, displayName: e.business.displayName, logoUrl: mediaPath(e.business.logoMediaId) },
    consumer: { firstName: firstName(e.consumer.profile?.fullName), email: forBusiness ? e.consumer.email : null, phone: forBusiness ? e.consumer.phone : null },
    event: {
      id: e.event.id,
      title: e.event.title,
      eventType: e.event.eventType,
      eventDate: isoDate(e.event.eventDate),
      dateFlexible: e.event.dateFlexible,
      city: e.event.city,
      location: e.event.location,
      expectedGuests: e.event.expectedGuests,
      budgetRange: e.event.budgetRange as EnquiryView["event"]["budgetRange"],
    },
    service: e.vendorService,
    quotations: e.quotations.map((q) => ({ id: q.id, reference: q.reference, version: q.version, status: q.status, total: money(q.totalMinor, q.currency) })),
    booking: e.quotations.find((q) => q.booking)?.booking ?? null,
  };
}

// ── Quotations ───────────────────────────────────────────────────────────────
export const quotationInclude = {
  items: { orderBy: { sortOrder: "asc" } },
  business: { select: { id: true, displayName: true } },
  enquiry: { select: { event: { select: { id: true, title: true, eventDate: true } } } },
  booking: { select: { id: true } },
} satisfies Prisma.QuotationInclude;

export function quotationView(q: Prisma.QuotationGetPayload<{ include: typeof quotationInclude }>): QuotationView {
  const expired = (q.status === "SENT") && q.validUntil !== null && isoDate(q.validUntil)! < new Date().toISOString().slice(0, 10);
  return {
    id: q.id,
    reference: q.reference,
    enquiryId: q.enquiryId,
    version: q.version,
    status: (expired ? "EXPIRED" : q.status) as QuotationView["status"],
    items: q.items.map((i) => ({ id: i.id, description: i.description, quantity: Number(i.quantity), unitPrice: money(i.unitPriceMinor, q.currency), lineTotal: money(i.lineTotalMinor, q.currency) })),
    subtotal: money(q.subtotalMinor, q.currency),
    discount: money(q.discountMinor, q.currency),
    tax: money(q.taxMinor, q.currency),
    total: money(q.totalMinor, q.currency),
    taxNote: q.taxNote,
    validUntil: isoDate(q.validUntil),
    terms: q.terms,
    sentAt: q.sentAt?.toISOString() ?? null,
    respondedAt: q.respondedAt?.toISOString() ?? null,
    createdAt: q.createdAt.toISOString(),
    business: q.business,
    event: { id: q.enquiry.event.id, title: q.enquiry.event.title, eventDate: isoDate(q.enquiry.event.eventDate) },
    bookingId: q.booking?.id ?? null,
  };
}

// ── Bookings ─────────────────────────────────────────────────────────────────
export const bookingInclude = {
  business: { select: { id: true, slug: true, displayName: true } },
  consumer: { select: { profile: { select: { fullName: true } } } },
  event: { select: { id: true, title: true, city: true } },
  history: { orderBy: { createdAt: "asc" } },
  review: { select: { rating: true, status: true } },
  quotation: { select: { enquiry: { select: { conversation: { select: { id: true } } } } } },
} satisfies Prisma.BookingInclude;

export function bookingView(b: Prisma.BookingGetPayload<{ include: typeof bookingInclude }>, forConsumer: boolean): BookingView {
  return {
    id: b.id,
    reference: b.reference,
    status: b.status as BookingView["status"],
    serviceDate: isoDate(b.serviceDate),
    total: money(b.totalMinor, b.currency),
    cancelledReason: b.cancelledReason,
    createdAt: b.createdAt.toISOString(),
    business: b.business,
    consumer: { firstName: firstName(b.consumer.profile?.fullName) },
    event: b.event,
    quotationId: b.quotationId,
    conversationId: b.quotation.enquiry.conversation?.id ?? null,
    history: b.history.map((h) => ({ toStatus: h.toStatus as BookingView["status"], fromStatus: h.fromStatus as BookingView["status"] | null, side: h.changedBySide, reason: h.reason, createdAt: h.createdAt.toISOString() })),
    review: b.review,
    canReview: forConsumer && b.status === "COMPLETED" && !b.review,
  };
}

// ── Partner: business ────────────────────────────────────────────────────────
export const businessInclude = { primaryCategory: { select: { id: true, slug: true, name: true } } } satisfies Prisma.BusinessInclude;
export function businessView(b: Prisma.BusinessGetPayload<{ include: typeof businessInclude }>, role: string): import("@lp/contracts").BusinessView {
  return {
    id: b.id,
    slug: b.slug,
    displayName: b.displayName,
    description: b.description,
    primaryCategory: b.primaryCategory,
    city: b.city,
    serviceAreas: b.serviceAreas,
    contactEmail: b.contactEmail,
    contactPhone: b.contactPhone,
    websiteUrl: b.websiteUrl,
    logoUrl: mediaPath(b.logoMediaId),
    coverUrl: mediaPath(b.coverMediaId),
    status: b.status as import("@lp/contracts").BusinessView["status"],
    verificationStatus: b.verificationStatus as import("@lp/contracts").BusinessView["verificationStatus"],
    listed: b.status === "ACTIVE" && b.verificationStatus === "VERIFIED" && b.publishedAt !== null,
    rating: { average: b.ratingAvg === null ? null : Number(b.ratingAvg), count: b.ratingCount },
    role: role as import("@lp/contracts").BusinessView["role"],
  };
}

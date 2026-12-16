import type { DashboardView } from "@lp/contracts";
import { requireUser } from "@/server/auth/session";
import { requireMembership } from "@/server/authz";
import { unreadCount } from "@/server/conversations";
import { db, json, route } from "@/server/http";

export const GET = route<RouteContext<"/api/v1/businesses/[businessId]/dashboard">>(async (request, context) => {
  const auth = await requireUser(request);
  const { businessId, business } = await requireMembership(auth.user.id, (await context.params).businessId);
  const prisma = db();
  const in30Days = new Date(Date.now() + 30 * 86400_000);
  const [newLeads, openLeads, quotesAwaitingReply, pendingBookings, upcomingBookings, services, portfolio, conversations] = await Promise.all([
    prisma.enquiry.count({ where: { businessId, status: "NEW" } }),
    prisma.enquiry.count({ where: { businessId, status: { in: ["NEW", "VIEWED", "RESPONDED", "QUOTED"] } } }),
    prisma.quotation.count({ where: { businessId, status: "SENT" } }),
    prisma.booking.count({ where: { businessId, status: "PENDING_VENDOR_CONFIRMATION" } }),
    prisma.booking.count({ where: { businessId, status: "CONFIRMED", serviceDate: { gte: new Date(new Date().toISOString().slice(0, 10)), lte: in30Days } } }),
    prisma.vendorService.count({ where: { businessId, status: "PUBLISHED" } }),
    prisma.portfolioItem.count({ where: { businessId, status: "PUBLISHED" } }),
    prisma.conversation.findMany({ where: { businessId }, select: { id: true }, orderBy: { lastMessageAt: "desc" }, take: 50 }),
  ]);
  const unread = (await Promise.all(conversations.map((c) => unreadCount(c.id, auth.user.id, "BUSINESS")))).reduce((a, b) => a + b, 0);
  const view: DashboardView = {
    newLeads, openLeads, quotesAwaitingReply, pendingBookings, upcomingBookings, unreadMessages: unread,
    rating: { average: business.ratingAvg === null ? null : Number(business.ratingAvg), count: business.ratingCount },
    checklist: { profile: Boolean(business.description && business.logoMediaId), services: services > 0, portfolio: portfolio > 0, verification: business.verificationStatus },
  };
  return json(view);
});

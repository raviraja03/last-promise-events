import type { VendorDetail } from "@lp/contracts";
import { authenticate } from "@/server/auth/session";
import { listedBusinessWhere } from "@/server/authz";
import { db, json, notFound, route } from "@/server/http";
import { portfolioInclude, portfolioView, reviewInclude, reviewView, serviceView, vendorCard, vendorCardInclude } from "@/server/views";

export const GET = route<RouteContext<"/api/v1/vendors/[slug]">>(async (request, context) => {
  const { slug } = await context.params;
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) throw notFound();
  const auth = await authenticate(request);
  const prisma = db();
  const business = await prisma.business.findFirst({
    where: { slug, ...listedBusinessWhere },
    include: {
      ...vendorCardInclude,
      services: { where: { status: "PUBLISHED" }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] },
      portfolioItems: { where: { status: "PUBLISHED" }, include: portfolioInclude, orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }], take: 20 },
      reviews: { where: { status: "PUBLISHED" }, include: reviewInclude, orderBy: { createdAt: "desc" }, take: 20 },
    },
  });
  if (!business) throw notFound("Vendor not found.");
  const [hasEnquiry, saved] = auth
    ? await Promise.all([
        prisma.enquiry.count({ where: { businessId: business.id, consumerUserId: auth.user.id } }),
        prisma.savedBusiness.count({ where: { businessId: business.id, userId: auth.user.id } }),
      ])
    : [0, 0];
  const detail: VendorDetail = {
    ...vendorCard(business),
    description: business.description,
    serviceAreas: business.serviceAreas,
    websiteUrl: business.websiteUrl,
    contact: hasEnquiry ? { email: business.contactEmail, phone: business.contactPhone } : null,
    services: business.services.map(serviceView),
    portfolio: business.portfolioItems.map(portfolioView),
    reviews: business.reviews.map(reviewView),
    saved: saved > 0,
  };
  return json(detail, 200, auth ? undefined : { "Cache-Control": "public, max-age=30" });
});

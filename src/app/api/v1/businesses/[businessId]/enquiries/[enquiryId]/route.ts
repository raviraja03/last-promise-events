import { requireUser } from "@/server/auth/session";
import { requireMembership } from "@/server/authz";
import { db, json, notFound, route, uuidParam } from "@/server/http";
import { enquiryInclude, enquiryView } from "@/server/views";

/** Opening a NEW lead marks it VIEWED. Draft quotations are included for the vendor. */
export const GET = route<RouteContext<"/api/v1/businesses/[businessId]/enquiries/[enquiryId]">>(async (request, context) => {
  const auth = await requireUser(request);
  const params = await context.params;
  const { businessId } = await requireMembership(auth.user.id, params.businessId);
  const id = uuidParam(params.enquiryId);
  await db().enquiry.updateMany({ where: { id, businessId, status: "NEW" }, data: { status: "VIEWED" } });
  const enquiry = await db().enquiry.findFirst({ where: { id, businessId }, include: { ...enquiryInclude, quotations: { orderBy: { version: "desc" }, select: { id: true, reference: true, version: true, status: true, totalMinor: true, currency: true, booking: { select: { id: true, status: true } } } } } });
  if (!enquiry) throw notFound("Lead not found.");
  return json(enquiryView(enquiry, true));
});

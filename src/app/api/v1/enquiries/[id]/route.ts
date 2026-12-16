import { requireUser } from "@/server/auth/session";
import { db, json, notFound, route, uuidParam } from "@/server/http";
import { enquiryInclude, enquiryView } from "@/server/views";

export const GET = route<RouteContext<"/api/v1/enquiries/[id]">>(async (request, context) => {
  const auth = await requireUser(request);
  const id = uuidParam((await context.params).id);
  const enquiry = await db().enquiry.findFirst({ where: { id, consumerUserId: auth.user.id }, include: enquiryInclude });
  if (!enquiry) throw notFound("Enquiry not found.");
  return json(enquiryView(enquiry, false));
});

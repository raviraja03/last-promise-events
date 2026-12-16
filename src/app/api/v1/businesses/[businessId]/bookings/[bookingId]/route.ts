import { requireUser } from "@/server/auth/session";
import { requireMembership } from "@/server/authz";
import { db, json, notFound, route, uuidParam } from "@/server/http";
import { bookingInclude, bookingView } from "@/server/views";

export const GET = route<RouteContext<"/api/v1/businesses/[businessId]/bookings/[bookingId]">>(async (request, context) => {
  const auth = await requireUser(request);
  const params = await context.params;
  const { businessId } = await requireMembership(auth.user.id, params.businessId);
  const booking = await db().booking.findFirst({ where: { id: uuidParam(params.bookingId), businessId }, include: bookingInclude });
  if (!booking) throw notFound("Booking not found.");
  return json(bookingView(booking, false));
});

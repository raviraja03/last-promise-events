import { requireUser } from "@/server/auth/session";
import { db, json, notFound, route, uuidParam } from "@/server/http";
import { bookingInclude, bookingView } from "@/server/views";

export const GET = route<RouteContext<"/api/v1/bookings/[id]">>(async (request, context) => {
  const auth = await requireUser(request);
  const id = uuidParam((await context.params).id);
  const booking = await db().booking.findFirst({ where: { id, consumerUserId: auth.user.id }, include: bookingInclude });
  if (!booking) throw notFound("Booking not found.");
  return json(bookingView(booking, true));
});

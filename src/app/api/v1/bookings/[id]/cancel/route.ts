import { requiredReasonSchema } from "@lp/contracts";
import { requireUser } from "@/server/auth/session";
import { transitionBooking } from "@/server/bookings";
import { db, json, notFound, readJson, route, uuidParam } from "@/server/http";
import { bookingView } from "@/server/views";

export const POST = route<RouteContext<"/api/v1/bookings/[id]/cancel">>(async (request, context) => {
  const auth = await requireUser(request);
  const id = uuidParam((await context.params).id);
  const input = await readJson(request, requiredReasonSchema);
  const owned = await db().booking.count({ where: { id, consumerUserId: auth.user.id } });
  if (!owned) throw notFound("Booking not found.");
  return json(bookingView(await transitionBooking(id, "CONSUMER", "cancel", auth.user.id, input.reason), true));
});

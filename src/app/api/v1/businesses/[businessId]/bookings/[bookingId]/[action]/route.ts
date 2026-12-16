import { bookingActions, reasonSchema } from "@lp/contracts";
import { requireUser } from "@/server/auth/session";
import { requireMembership } from "@/server/authz";
import { transitionBooking } from "@/server/bookings";
import { db, json, notFound, readJson, route, uuidParam } from "@/server/http";
import { bookingView } from "@/server/views";

/** POST …/bookings/{id}/confirm | decline | complete | cancel. Decline and cancel need a reason; admins are notified. */
export const POST = route<RouteContext<"/api/v1/businesses/[businessId]/bookings/[bookingId]/[action]">>(async (request, context) => {
  const auth = await requireUser(request);
  const params = await context.params;
  const action = bookingActions.find((a) => a === params.action);
  if (!action) throw notFound();
  const { businessId } = await requireMembership(auth.user.id, params.businessId, "MANAGER");
  const id = uuidParam(params.bookingId);
  const input = await readJson(request, reasonSchema);
  if (!(await db().booking.count({ where: { id, businessId } }))) throw notFound("Booking not found.");
  return json(bookingView(await transitionBooking(id, "BUSINESS", action, auth.user.id, input.reason), false));
});

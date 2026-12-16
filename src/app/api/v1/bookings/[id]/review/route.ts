import { reviewInputSchema } from "@lp/contracts";
import { requireUser } from "@/server/auth/session";
import { conflict, db, json, notFound, readJson, route, uuidParam } from "@/server/http";
import { notifyAdmins } from "@/server/notify";

/** Reviews are held for admin moderation before they are published (business decision 2026-12-16). */
export const POST = route<RouteContext<"/api/v1/bookings/[id]/review">>(async (request, context) => {
  const auth = await requireUser(request, { verified: true });
  const id = uuidParam((await context.params).id);
  const input = await readJson(request, reviewInputSchema);
  const booking = await db().booking.findFirst({ where: { id, consumerUserId: auth.user.id }, include: { review: true, business: { select: { displayName: true } } } });
  if (!booking) throw notFound("Booking not found.");
  if (booking.review) return json({ id: booking.review.id, status: booking.review.status }, 200);
  if (booking.status !== "COMPLETED") throw conflict("You can review a booking once it is completed.", "INVALID_TRANSITION");
  const review = await db().review.create({ data: { bookingId: id, businessId: booking.businessId, authorUserId: auth.user.id, rating: input.rating, title: input.title || null, body: input.body || null } });
  await notifyAdmins("Review awaiting moderation", `A ${input.rating}-star review of ${booking.business.displayName} is waiting for moderation in /admin/reviews.`);
  return json({ id: review.id, status: review.status }, 201);
});

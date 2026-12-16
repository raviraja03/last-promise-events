import { reviewReplySchema } from "@lp/contracts";
import { requireUser } from "@/server/auth/session";
import { requireMembership } from "@/server/authz";
import { conflict, db, noContent, notFound, readJson, route, uuidParam } from "@/server/http";

export const POST = route<RouteContext<"/api/v1/businesses/[businessId]/reviews/[reviewId]/reply">>(async (request, context) => {
  const auth = await requireUser(request);
  const params = await context.params;
  const { businessId } = await requireMembership(auth.user.id, params.businessId, "MANAGER");
  const input = await readJson(request, reviewReplySchema);
  const review = await db().review.findFirst({ where: { id: uuidParam(params.reviewId), businessId, status: "PUBLISHED" } });
  if (!review) throw notFound("Review not found.");
  if (review.vendorReply) throw conflict("You have already replied to this review.");
  await db().review.update({ where: { id: review.id }, data: { vendorReply: input.reply, vendorRepliedAt: new Date() } });
  return noContent();
});

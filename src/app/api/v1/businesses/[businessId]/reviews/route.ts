import { requireUser } from "@/server/auth/session";
import { requireMembership } from "@/server/authz";
import { db, json, route } from "@/server/http";
import { reviewInclude, reviewView } from "@/server/views";

export const GET = route<RouteContext<"/api/v1/businesses/[businessId]/reviews">>(async (request, context) => {
  const auth = await requireUser(request);
  const { businessId } = await requireMembership(auth.user.id, (await context.params).businessId);
  const rows = await db().review.findMany({ where: { businessId, status: { in: ["PUBLISHED", "PENDING_MODERATION"] } }, include: reviewInclude, orderBy: { createdAt: "desc" }, take: 100 });
  return json({ items: rows.map((r) => ({ ...reviewView(r), status: r.status })), nextCursor: null });
});

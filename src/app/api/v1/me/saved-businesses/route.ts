import { pageQuerySchema } from "@lp/contracts";
import { requireUser } from "@/server/auth/session";
import { db, json, query, route } from "@/server/http";
import { vendorCard, vendorCardInclude } from "@/server/views";
import { listedBusinessWhere } from "@/server/authz";

export const GET = route(async (request) => {
  const auth = await requireUser(request);
  const { limit } = query(request, pageQuerySchema);
  const rows = await db().savedBusiness.findMany({
    where: { userId: auth.user.id, business: listedBusinessWhere },
    include: { business: { include: vendorCardInclude } },
    orderBy: { createdAt: "desc" },
    take: limit,
  });
  return json({ items: rows.map((r) => vendorCard(r.business)), nextCursor: null });
});

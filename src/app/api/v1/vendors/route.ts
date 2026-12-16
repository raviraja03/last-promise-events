import { vendorSearchSchema } from "@lp/contracts";
import { listedBusinessWhere } from "@/server/authz";
import { cursorArgs, db, json, page, query, route } from "@/server/http";
import { vendorCard, vendorCardInclude } from "@/server/views";

/** Public vendor discovery (guest browsing allowed): only approved, listed vendors. */
export const GET = route(async (request) => {
  const q = query(request, vendorSearchSchema);
  const rows = await db().business.findMany({
    where: {
      ...listedBusinessWhere,
      ...(q.category ? { primaryCategory: { slug: q.category } } : {}),
      ...(q.city ? { OR: [{ city: { contains: q.city, mode: "insensitive" } }, { serviceAreas: { has: q.city } }] } : {}),
      ...(q.q ? { AND: [{ OR: [{ displayName: { contains: q.q, mode: "insensitive" } }, { description: { contains: q.q, mode: "insensitive" } }, { services: { some: { status: "PUBLISHED", title: { contains: q.q, mode: "insensitive" } } } }] }] } : {}),
    },
    include: vendorCardInclude,
    orderBy: [{ ratingCount: "desc" }, { publishedAt: "desc" }, { id: "asc" }],
    ...cursorArgs(q.cursor, q.limit),
  });
  const result = page(rows, q.limit);
  return json({ items: result.items.map(vendorCard), nextCursor: result.nextCursor }, 200, { "Cache-Control": "public, max-age=30" });
});

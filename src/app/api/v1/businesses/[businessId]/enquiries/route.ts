import { enquiryStatuses, pageQuerySchema } from "@lp/contracts";
import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { requireMembership } from "@/server/authz";
import { cursorArgs, db, json, page, query, route } from "@/server/http";
import { enquiryInclude, enquiryView } from "@/server/views";

const listSchema = pageQuerySchema.extend({ status: z.enum(enquiryStatuses).optional(), open: z.enum(["true"]).optional() });

/** Leads inbox. */
export const GET = route<RouteContext<"/api/v1/businesses/[businessId]/enquiries">>(async (request, context) => {
  const auth = await requireUser(request);
  const { businessId } = await requireMembership(auth.user.id, (await context.params).businessId);
  const q = query(request, listSchema);
  const rows = await db().enquiry.findMany({
    where: { businessId, ...(q.status ? { status: q.status } : {}), ...(q.open ? { status: { in: ["NEW", "VIEWED", "RESPONDED", "QUOTED"] } } : {}) },
    include: enquiryInclude,
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    ...cursorArgs(q.cursor, q.limit),
  });
  const result = page(rows, q.limit);
  return json({ items: result.items.map((e) => enquiryView(e, true)), nextCursor: result.nextCursor });
});

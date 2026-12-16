import { bookingStatuses, pageQuerySchema } from "@lp/contracts";
import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { requireMembership } from "@/server/authz";
import { cursorArgs, db, json, page, query, route } from "@/server/http";
import { bookingInclude, bookingView } from "@/server/views";

const listSchema = pageQuerySchema.extend({ status: z.enum(bookingStatuses).optional(), active: z.enum(["true"]).optional() });

export const GET = route<RouteContext<"/api/v1/businesses/[businessId]/bookings">>(async (request, context) => {
  const auth = await requireUser(request);
  const { businessId } = await requireMembership(auth.user.id, (await context.params).businessId);
  const q = query(request, listSchema);
  const rows = await db().booking.findMany({
    where: { businessId, ...(q.status ? { status: q.status } : {}), ...(q.active ? { status: { in: ["PENDING_VENDOR_CONFIRMATION", "CONFIRMED"] } } : {}) },
    include: bookingInclude,
    orderBy: [{ serviceDate: "asc" }, { id: "asc" }],
    ...cursorArgs(q.cursor, q.limit),
  });
  const result = page(rows, q.limit);
  return json({ items: result.items.map((b) => bookingView(b, false)), nextCursor: result.nextCursor });
});

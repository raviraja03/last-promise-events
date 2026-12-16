import { pageQuerySchema } from "@lp/contracts";
import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { cursorArgs, db, json, page, query, route } from "@/server/http";
import { bookingInclude, bookingView } from "@/server/views";

const listSchema = pageQuerySchema.extend({ upcoming: z.enum(["true", "false"]).optional() });

export const GET = route(async (request) => {
  const auth = await requireUser(request);
  const q = query(request, listSchema);
  const upcoming = q.upcoming === "true";
  const rows = await db().booking.findMany({
    where: { consumerUserId: auth.user.id, ...(upcoming ? { status: { in: ["PENDING_VENDOR_CONFIRMATION", "CONFIRMED"] } } : {}) },
    include: bookingInclude,
    orderBy: upcoming ? [{ serviceDate: "asc" }, { id: "asc" }] : [{ createdAt: "desc" }, { id: "asc" }],
    ...cursorArgs(q.cursor, q.limit),
  });
  const result = page(rows, q.limit);
  return json({ items: result.items.map((b) => bookingView(b, true)), nextCursor: result.nextCursor });
});

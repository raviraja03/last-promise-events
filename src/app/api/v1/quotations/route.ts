import { pageQuerySchema } from "@lp/contracts";
import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { cursorArgs, db, json, page, query, route } from "@/server/http";
import { quotationInclude, quotationView } from "@/server/views";

const listSchema = pageQuerySchema.extend({ enquiryId: z.uuid().optional() });

export const GET = route(async (request) => {
  const auth = await requireUser(request);
  const q = query(request, listSchema);
  const rows = await db().quotation.findMany({
    where: { consumerUserId: auth.user.id, status: { not: "DRAFT" }, ...(q.enquiryId ? { enquiryId: q.enquiryId } : {}) },
    include: quotationInclude,
    orderBy: [{ sentAt: "desc" }, { id: "asc" }],
    ...cursorArgs(q.cursor, q.limit),
  });
  const result = page(rows, q.limit);
  return json({ items: result.items.map(quotationView), nextCursor: result.nextCursor });
});

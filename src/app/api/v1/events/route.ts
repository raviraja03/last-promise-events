import { eventInputSchema, pageQuerySchema } from "@lp/contracts";
import { requireUser } from "@/server/auth/session";
import { cursorArgs, db, json, page, query, readJson, route, toDate } from "@/server/http";
import { eventInclude, eventView } from "@/server/views";

export const GET = route(async (request) => {
  const auth = await requireUser(request);
  const q = query(request, pageQuerySchema);
  const rows = await db().event.findMany({ where: { ownerUserId: auth.user.id }, include: eventInclude, orderBy: [{ createdAt: "desc" }, { id: "asc" }], ...cursorArgs(q.cursor, q.limit) });
  const result = page(rows, q.limit);
  return json({ items: result.items.map(eventView), nextCursor: result.nextCursor });
});

export const POST = route(async (request) => {
  const auth = await requireUser(request);
  const input = await readJson(request, eventInputSchema);
  const event = await db().event.create({
    data: { ownerUserId: auth.user.id, title: input.title, eventType: input.eventType, eventDate: toDate(input.eventDate), dateFlexible: input.dateFlexible, city: input.city, location: input.location, expectedGuests: input.expectedGuests, budgetRange: input.budgetRange, notes: input.notes },
    include: eventInclude,
  });
  return json(eventView(event), 201);
});

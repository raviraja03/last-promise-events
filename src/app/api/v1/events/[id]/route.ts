import { eventUpdateSchema } from "@lp/contracts";
import { requireUser } from "@/server/auth/session";
import { conflict, db, json, noContent, notFound, readJson, route, toDate, uuidParam } from "@/server/http";
import { eventInclude, eventView } from "@/server/views";

type Ctx = RouteContext<"/api/v1/events/[id]">;

async function ownEvent(request: Request, context: Ctx) {
  const auth = await requireUser(request);
  const id = uuidParam((await context.params).id);
  const event = await db().event.findFirst({ where: { id, ownerUserId: auth.user.id }, include: eventInclude });
  if (!event) throw notFound("Event not found.");
  return event;
}

export const GET = route<Ctx>(async (request, context) => json(eventView(await ownEvent(request, context))));

export const PATCH = route<Ctx>(async (request, context) => {
  const event = await ownEvent(request, context);
  const input = await readJson(request, eventUpdateSchema);
  if (event.status === "BOOKED" && input.status === "CANCELLED") throw conflict("Cancel the event's bookings first.");
  const updated = await db().event.update({
    where: { id: event.id },
    data: { ...input, eventDate: input.eventDate === undefined ? undefined : toDate(input.eventDate) },
    include: eventInclude,
  });
  return json(eventView(updated));
});

export const DELETE = route<Ctx>(async (request, context) => {
  const event = await ownEvent(request, context);
  if (event._count.bookings > 0) throw conflict("This event has bookings. Cancel it instead of deleting it.");
  await db().event.delete({ where: { id: event.id } });
  return noContent();
});

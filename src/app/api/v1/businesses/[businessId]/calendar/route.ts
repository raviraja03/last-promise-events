import type { CalendarEntry } from "@lp/contracts";
import { isoDateSchema } from "@lp/contracts";
import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { requireMembership } from "@/server/authz";
import { db, isoDate, json, query, route, toDate } from "@/server/http";

const schema = z.object({ from: isoDateSchema, to: isoDateSchema });

export const GET = route<RouteContext<"/api/v1/businesses/[businessId]/calendar">>(async (request, context) => {
  const auth = await requireUser(request);
  const { businessId } = await requireMembership(auth.user.id, (await context.params).businessId);
  const q = query(request, schema);
  const blocks = await db().availabilityBlock.findMany({
    where: { businessId, startsOn: { lte: toDate(q.to)! }, endsOn: { gte: toDate(q.from)! } },
    include: { booking: { select: { reference: true, event: { select: { title: true } } } } },
    orderBy: { startsOn: "asc" },
    take: 500,
  });
  const items: CalendarEntry[] = blocks.map((b) => ({
    id: b.id, kind: b.kind as CalendarEntry["kind"], startsOn: isoDate(b.startsOn)!, endsOn: isoDate(b.endsOn)!, note: b.note, bookingId: b.bookingId,
    label: b.booking ? `${b.booking.event.title} · ${b.booking.reference}` : b.kind === "TENTATIVE" ? "Tentative" : "Unavailable",
  }));
  return json({ items });
});

import { availabilityBlockSchema } from "@lp/contracts";
import { requireUser } from "@/server/auth/session";
import { requireMembership } from "@/server/authz";
import { db, json, readJson, route, toDate } from "@/server/http";

export const POST = route<RouteContext<"/api/v1/businesses/[businessId]/availability-blocks">>(async (request, context) => {
  const auth = await requireUser(request);
  const { businessId } = await requireMembership(auth.user.id, (await context.params).businessId, "MANAGER");
  const input = await readJson(request, availabilityBlockSchema);
  const overlapping = await db().availabilityBlock.count({ where: { businessId, startsOn: { lte: toDate(input.endsOn)! }, endsOn: { gte: toDate(input.startsOn)! } } });
  const block = await db().availabilityBlock.create({ data: { businessId, startsOn: toDate(input.startsOn)!, endsOn: toDate(input.endsOn)!, kind: input.kind, note: input.note, createdByUserId: auth.user.id } });
  // Vendors can take several events a day, so overlaps are a warning, not an error.
  return json({ id: block.id, overlapping }, 201);
});

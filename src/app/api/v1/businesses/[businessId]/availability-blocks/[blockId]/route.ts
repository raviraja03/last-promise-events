import { requireUser } from "@/server/auth/session";
import { requireMembership } from "@/server/authz";
import { conflict, db, noContent, notFound, route, uuidParam } from "@/server/http";

export const DELETE = route<RouteContext<"/api/v1/businesses/[businessId]/availability-blocks/[blockId]">>(async (request, context) => {
  const auth = await requireUser(request);
  const params = await context.params;
  const { businessId } = await requireMembership(auth.user.id, params.businessId, "MANAGER");
  const block = await db().availabilityBlock.findFirst({ where: { id: uuidParam(params.blockId), businessId } });
  if (!block) throw notFound();
  if (block.kind === "BOOKED") throw conflict("Booked dates follow their booking. Cancel the booking instead.");
  await db().availabilityBlock.delete({ where: { id: block.id } });
  return noContent();
});

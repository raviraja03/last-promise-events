import { requireUser } from "@/server/auth/session";
import { listedBusinessWhere } from "@/server/authz";
import { db, noContent, notFound, route, uuidParam } from "@/server/http";

type Ctx = RouteContext<"/api/v1/me/saved-businesses/[businessId]">;

export const PUT = route<Ctx>(async (request, context) => {
  const auth = await requireUser(request);
  const businessId = uuidParam((await context.params).businessId);
  const exists = await db().business.count({ where: { id: businessId, ...listedBusinessWhere } });
  if (!exists) throw notFound("Vendor not found.");
  await db().savedBusiness.upsert({ where: { userId_businessId: { userId: auth.user.id, businessId } }, update: {}, create: { userId: auth.user.id, businessId } });
  return noContent();
});

export const DELETE = route<Ctx>(async (request, context) => {
  const auth = await requireUser(request);
  const businessId = uuidParam((await context.params).businessId);
  await db().savedBusiness.deleteMany({ where: { userId: auth.user.id, businessId } });
  return noContent();
});

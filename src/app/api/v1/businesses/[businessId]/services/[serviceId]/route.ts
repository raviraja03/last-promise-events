import { serviceInputSchema } from "@lp/contracts";
import { requireUser } from "@/server/auth/session";
import { requireMembership } from "@/server/authz";
import { db, json, noContent, notFound, readJson, route, uuidParam } from "@/server/http";
import { serviceView } from "@/server/views";

type Ctx = RouteContext<"/api/v1/businesses/[businessId]/services/[serviceId]">;
const toMinor = (rupees?: number) => (rupees === undefined ? null : BigInt(Math.round(rupees * 100)));

async function load(request: Request, context: Ctx) {
  const auth = await requireUser(request);
  const params = await context.params;
  const { businessId } = await requireMembership(auth.user.id, params.businessId, "MANAGER");
  const service = await db().vendorService.findFirst({ where: { id: uuidParam(params.serviceId), businessId, status: { not: "ARCHIVED" } } });
  if (!service) throw notFound("Service not found.");
  return service;
}

/** Full replacement of the editable fields (the app always sends the whole form). */
export const PATCH = route<Ctx>(async (request, context) => {
  const service = await load(request, context);
  const input = await readJson(request, serviceInputSchema);
  // An unchanged category may have been retired since; only a new choice must be active.
  if (input.categoryId !== service.categoryId && !(await db().serviceCategory.count({ where: { id: input.categoryId, active: true } }))) throw notFound("Category not found.");
  const updated = await db().vendorService.update({
    where: { id: service.id },
    data: { categoryId: input.categoryId, title: input.title, description: input.description ?? null, pricingType: input.pricingType, priceMinMinor: input.pricingType === "ON_REQUEST" ? null : toMinor(input.priceMin), priceMaxMinor: input.pricingType === "RANGE" ? toMinor(input.priceMax) : null, priceUnit: input.priceUnit ?? null, status: input.status },
  });
  return json(serviceView(updated));
});

export const DELETE = route<Ctx>(async (request, context) => {
  const service = await load(request, context);
  await db().vendorService.update({ where: { id: service.id }, data: { status: "ARCHIVED" } });
  return noContent();
});

import { serviceInputSchema } from "@lp/contracts";
import { requireUser } from "@/server/auth/session";
import { requireMembership } from "@/server/authz";
import { db, json, notFound, readJson, route } from "@/server/http";
import { serviceView } from "@/server/views";

type Ctx = RouteContext<"/api/v1/businesses/[businessId]/services">;
const toMinor = (rupees?: number) => (rupees === undefined ? null : BigInt(Math.round(rupees * 100)));

export const GET = route<Ctx>(async (request, context) => {
  const auth = await requireUser(request);
  const { businessId } = await requireMembership(auth.user.id, (await context.params).businessId);
  const rows = await db().vendorService.findMany({ where: { businessId, status: { not: "ARCHIVED" } }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] });
  return json({ items: rows.map(serviceView), nextCursor: null });
});

export const POST = route<Ctx>(async (request, context) => {
  const auth = await requireUser(request);
  const { businessId } = await requireMembership(auth.user.id, (await context.params).businessId, "MANAGER");
  const input = await readJson(request, serviceInputSchema);
  if (!(await db().serviceCategory.count({ where: { id: input.categoryId, active: true } }))) throw notFound("Category not found.");
  const service = await db().vendorService.create({
    data: { businessId, categoryId: input.categoryId, title: input.title, description: input.description, pricingType: input.pricingType, priceMinMinor: input.pricingType === "ON_REQUEST" ? null : toMinor(input.priceMin), priceMaxMinor: input.pricingType === "RANGE" ? toMinor(input.priceMax) : null, priceUnit: input.priceUnit, status: input.status },
  });
  return json(serviceView(service), 201);
});

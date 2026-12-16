import { updateBusinessSchema } from "@lp/contracts";
import { requireUser } from "@/server/auth/session";
import { requireMembership } from "@/server/authz";
import { db, HttpError, json, notFound, readJson, route } from "@/server/http";
import { businessInclude, businessView } from "@/server/views";

type Ctx = RouteContext<"/api/v1/businesses/[businessId]">;

export const GET = route<Ctx>(async (request, context) => {
  const auth = await requireUser(request);
  const membership = await requireMembership(auth.user.id, (await context.params).businessId);
  const business = await db().business.findUniqueOrThrow({ where: { id: membership.businessId }, include: businessInclude });
  return json(businessView(business, membership.role));
});

export const PATCH = route<Ctx>(async (request, context) => {
  const auth = await requireUser(request);
  const membership = await requireMembership(auth.user.id, (await context.params).businessId, "MANAGER");
  const input = await readJson(request, updateBusinessSchema);
  const prisma = db();
  for (const [field, purpose] of [["logoMediaId", "BUSINESS_LOGO"], ["coverMediaId", "BUSINESS_COVER"]] as const) {
    const mediaId = input[field];
    if (mediaId && !(await prisma.mediaAsset.count({ where: { id: mediaId, businessId: membership.businessId, purpose } }))) {
      throw new HttpError(422, "VALIDATION_FAILED", "Please review the highlighted fields.", { [field]: ["Upload the image again."] });
    }
  }
  if (input.primaryCategoryId && !(await prisma.serviceCategory.count({ where: { id: input.primaryCategoryId, active: true } }))) throw notFound("Category not found.");
  const business = await prisma.business.update({
    where: { id: membership.businessId },
    data: { ...input, websiteUrl: input.websiteUrl === undefined ? undefined : input.websiteUrl || null },
    include: businessInclude,
  });
  return json(businessView(business, membership.role));
});

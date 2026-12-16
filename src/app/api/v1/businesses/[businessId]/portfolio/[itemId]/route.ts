import { portfolioInputSchema } from "@lp/contracts";
import { requireUser } from "@/server/auth/session";
import { requireMembership } from "@/server/authz";
import { db, json, noContent, notFound, readJson, route, toDate, uuidParam } from "@/server/http";
import { portfolioInclude, portfolioView } from "@/server/views";
import { assertPortfolioMedia } from "@/server/portfolio";

type Ctx = RouteContext<"/api/v1/businesses/[businessId]/portfolio/[itemId]">;

async function load(request: Request, context: Ctx) {
  const auth = await requireUser(request);
  const params = await context.params;
  const { businessId } = await requireMembership(auth.user.id, params.businessId, "MANAGER");
  const item = await db().portfolioItem.findFirst({ where: { id: uuidParam(params.itemId), businessId, status: { not: "ARCHIVED" } } });
  if (!item) throw notFound("Portfolio item not found.");
  return item;
}

export const PATCH = route<Ctx>(async (request, context) => {
  const item = await load(request, context);
  const input = await readJson(request, portfolioInputSchema);
  await assertPortfolioMedia(item.businessId, input.mediaIds);
  const updated = await db().$transaction(async (tx) => {
    await tx.portfolioMedia.deleteMany({ where: { portfolioItemId: item.id } });
    return tx.portfolioItem.update({
      where: { id: item.id },
      data: { title: input.title, description: input.description ?? null, eventType: input.eventType ?? null, city: input.city ?? null, eventDate: toDate(input.eventDate), status: input.status, media: { create: input.mediaIds.map((mediaId, sortOrder) => ({ mediaId, sortOrder })) } },
      include: portfolioInclude,
    });
  });
  return json(portfolioView(updated));
});

export const DELETE = route<Ctx>(async (request, context) => {
  const item = await load(request, context);
  await db().portfolioItem.update({ where: { id: item.id }, data: { status: "ARCHIVED" } });
  return noContent();
});

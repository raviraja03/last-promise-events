import { portfolioInputSchema } from "@lp/contracts";
import { requireUser } from "@/server/auth/session";
import { requireMembership } from "@/server/authz";
import { db, json, readJson, route, toDate } from "@/server/http";
import { assertPortfolioMedia } from "@/server/portfolio";
import { portfolioInclude, portfolioView } from "@/server/views";

type Ctx = RouteContext<"/api/v1/businesses/[businessId]/portfolio">;

export const GET = route<Ctx>(async (request, context) => {
  const auth = await requireUser(request);
  const { businessId } = await requireMembership(auth.user.id, (await context.params).businessId);
  const rows = await db().portfolioItem.findMany({ where: { businessId, status: { not: "ARCHIVED" } }, include: portfolioInclude, orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }] });
  return json({ items: rows.map(portfolioView), nextCursor: null });
});

export const POST = route<Ctx>(async (request, context) => {
  const auth = await requireUser(request);
  const { businessId } = await requireMembership(auth.user.id, (await context.params).businessId, "MANAGER");
  const input = await readJson(request, portfolioInputSchema);
  await assertPortfolioMedia(businessId, input.mediaIds);
  const item = await db().portfolioItem.create({
    data: { businessId, title: input.title, description: input.description, eventType: input.eventType, city: input.city, eventDate: toDate(input.eventDate), status: input.status, media: { create: input.mediaIds.map((mediaId, sortOrder) => ({ mediaId, sortOrder })) } },
    include: portfolioInclude,
  });
  return json(portfolioView(item), 201);
});

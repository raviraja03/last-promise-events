import { requireUser } from "@/server/auth/session";
import { db, json, notFound, route, uuidParam } from "@/server/http";
import { quotationInclude, quotationView } from "@/server/views";

export const GET = route<RouteContext<"/api/v1/quotations/[id]">>(async (request, context) => {
  const auth = await requireUser(request);
  const id = uuidParam((await context.params).id);
  const quotation = await db().quotation.findFirst({ where: { id, consumerUserId: auth.user.id, status: { not: "DRAFT" } }, include: quotationInclude });
  if (!quotation) throw notFound("Quotation not found.");
  return json(quotationView(quotation));
});

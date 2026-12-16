import { requireUser } from "@/server/auth/session";
import { requireMembership } from "@/server/authz";
import { conflict, db, json, notFound, route, uuidParam } from "@/server/http";
import { notifyUser } from "@/server/notify";
import { quotationInclude, quotationView } from "@/server/views";

export const POST = route<RouteContext<"/api/v1/businesses/[businessId]/quotations/[quotationId]/withdraw">>(async (request, context) => {
  const auth = await requireUser(request);
  const params = await context.params;
  const { businessId, business } = await requireMembership(auth.user.id, params.businessId, "MANAGER");
  const id = uuidParam(params.quotationId);
  const quotation = await db().quotation.findFirst({ where: { id, businessId } });
  if (!quotation) throw notFound("Quotation not found.");
  const updated = await db().$transaction(async (tx) => {
    const claimed = await tx.quotation.updateMany({ where: { id, status: { in: ["DRAFT", "SENT"] } }, data: { status: "WITHDRAWN" } });
    if (claimed.count !== 1) throw conflict("This quotation can no longer be withdrawn.", "INVALID_TRANSITION");
    if (quotation.status === "SENT") await notifyUser(quotation.consumerUserId, { app: "CONSUMER", type: "QUOTATION_WITHDRAWN", title: business.displayName, body: `Quotation ${quotation.reference} was withdrawn.`, data: { quotationId: id } }, tx);
    return tx.quotation.findUniqueOrThrow({ where: { id }, include: quotationInclude });
  });
  return json(quotationView(updated));
});

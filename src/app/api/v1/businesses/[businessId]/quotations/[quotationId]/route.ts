import { quotationInputSchema } from "@lp/contracts";
import { requireUser } from "@/server/auth/session";
import { requireMembership } from "@/server/authz";
import { conflict, db, json, notFound, readJson, route, uuidParam } from "@/server/http";
import { quotationData } from "@/server/quotations";
import { quotationInclude, quotationView } from "@/server/views";

type Ctx = RouteContext<"/api/v1/businesses/[businessId]/quotations/[quotationId]">;

export const GET = route<Ctx>(async (request, context) => {
  const auth = await requireUser(request);
  const params = await context.params;
  const { businessId } = await requireMembership(auth.user.id, params.businessId);
  const quotation = await db().quotation.findFirst({ where: { id: uuidParam(params.quotationId), businessId }, include: quotationInclude });
  if (!quotation) throw notFound("Quotation not found.");
  return json(quotationView(quotation));
});

/** Drafts only: a sent quotation is immutable; revise by creating a new version. */
export const PATCH = route<Ctx>(async (request, context) => {
  const auth = await requireUser(request);
  const params = await context.params;
  const { businessId } = await requireMembership(auth.user.id, params.businessId, "MANAGER");
  const input = await readJson(request, quotationInputSchema);
  const quotation = await db().quotation.findFirst({ where: { id: uuidParam(params.quotationId), businessId, enquiryId: input.enquiryId } });
  if (!quotation) throw notFound("Quotation not found.");
  if (quotation.status !== "DRAFT") throw conflict("Only drafts can be edited. Create a new version instead.", "INVALID_TRANSITION");
  const data = quotationData(input);
  const updated = await db().$transaction(async (tx) => {
    await tx.quotationItem.deleteMany({ where: { quotationId: quotation.id } });
    return tx.quotation.update({ where: { id: quotation.id }, data: { ...data, items: { create: data.items } }, include: quotationInclude });
  });
  return json(quotationView(updated));
});

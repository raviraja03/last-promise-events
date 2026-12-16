import { reasonSchema } from "@lp/contracts";
import { requireUser } from "@/server/auth/session";
import { conflict, db, json, notFound, readJson, route, uuidParam } from "@/server/http";
import { notifyBusiness } from "@/server/notify";
import { quotationInclude, quotationView } from "@/server/views";

export const POST = route<RouteContext<"/api/v1/quotations/[id]/decline">>(async (request, context) => {
  const auth = await requireUser(request);
  const id = uuidParam((await context.params).id);
  const input = await readJson(request, reasonSchema);
  const prisma = db();
  const quotation = await prisma.quotation.findFirst({ where: { id, consumerUserId: auth.user.id, status: { not: "DRAFT" } }, include: { enquiry: { select: { conversation: { select: { id: true } } } } } });
  if (!quotation) throw notFound("Quotation not found.");
  const updated = await prisma.$transaction(async (tx) => {
    const claimed = await tx.quotation.updateMany({ where: { id, status: "SENT" }, data: { status: "DECLINED", respondedAt: new Date() } });
    if (claimed.count !== 1) throw conflict("This quotation can no longer be declined.", "INVALID_TRANSITION");
    const conversationId = quotation.enquiry.conversation?.id;
    if (conversationId) {
      const message = await tx.message.create({ data: { conversationId, senderSide: "SYSTEM", body: `The customer declined quotation ${quotation.reference}.${input.reason ? ` Reason: ${input.reason}` : ""}` } });
      await tx.conversation.update({ where: { id: conversationId }, data: { lastMessageAt: message.createdAt } });
    }
    await notifyBusiness(quotation.businessId, { type: "QUOTATION_DECLINED", title: "Quotation declined", body: `${quotation.reference} was declined.`, data: { quotationId: id } }, tx);
    return tx.quotation.findUniqueOrThrow({ where: { id }, include: quotationInclude });
  });
  return json(quotationView(updated));
});

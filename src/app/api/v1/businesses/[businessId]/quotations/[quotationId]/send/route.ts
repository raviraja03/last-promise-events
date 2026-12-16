import { requireUser } from "@/server/auth/session";
import { requireMembership } from "@/server/authz";
import { conflict, db, json, notFound, route, uuidParam } from "@/server/http";
import { notifyUser } from "@/server/notify";
import { quotationInclude, quotationView } from "@/server/views";

const money = (minor: bigint) => `₹${(Number(minor) / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

/** Sends a draft to the customer; earlier sent versions are superseded. Safe to retry. */
export const POST = route<RouteContext<"/api/v1/businesses/[businessId]/quotations/[quotationId]/send">>(async (request, context) => {
  const auth = await requireUser(request);
  const params = await context.params;
  const { businessId, business } = await requireMembership(auth.user.id, params.businessId, "MANAGER");
  const prisma = db();
  const quotation = await prisma.quotation.findFirst({ where: { id: uuidParam(params.quotationId), businessId }, include: { enquiry: { include: { conversation: { select: { id: true } } } } } });
  if (!quotation) throw notFound("Quotation not found.");
  if (quotation.status === "SENT") return json(quotationView(await prisma.quotation.findUniqueOrThrow({ where: { id: quotation.id }, include: quotationInclude })));
  if (quotation.status !== "DRAFT") throw conflict("Only drafts can be sent.", "INVALID_TRANSITION");
  if (!["NEW", "VIEWED", "RESPONDED", "QUOTED"].includes(quotation.enquiry.status)) throw conflict("This lead is closed.", "INVALID_TRANSITION");
  const sent = await prisma.$transaction(async (tx) => {
    const claimed = await tx.quotation.updateMany({ where: { id: quotation.id, status: "DRAFT" }, data: { status: "SENT", sentAt: new Date() } });
    if (claimed.count !== 1) throw conflict("This quotation was just changed. Refresh and try again.");
    await tx.quotation.updateMany({ where: { enquiryId: quotation.enquiryId, status: "SENT", id: { not: quotation.id } }, data: { status: "SUPERSEDED" } });
    await tx.enquiry.update({ where: { id: quotation.enquiryId }, data: { status: "QUOTED" } });
    if (quotation.enquiry.conversation) {
      const message = await tx.message.create({ data: { conversationId: quotation.enquiry.conversation.id, senderSide: "SYSTEM", body: `${business.displayName} sent quotation ${quotation.reference} (version ${quotation.version}) for ${money(quotation.totalMinor)}.` } });
      await tx.conversation.update({ where: { id: quotation.enquiry.conversation.id }, data: { lastMessageAt: message.createdAt } });
    }
    await notifyUser(quotation.consumerUserId, { app: "CONSUMER", type: "QUOTATION_RECEIVED", title: "New quotation", body: `${business.displayName} sent you a quotation for ${money(quotation.totalMinor)}.`, data: { quotationId: quotation.id } }, tx);
    return tx.quotation.findUniqueOrThrow({ where: { id: quotation.id }, include: quotationInclude });
  });
  return json(quotationView(sent));
});

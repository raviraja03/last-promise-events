import { requiredReasonSchema } from "@lp/contracts";
import { requireUser } from "@/server/auth/session";
import { requireMembership } from "@/server/authz";
import { conflict, db, json, notFound, readJson, route, uuidParam } from "@/server/http";
import { notifyUser } from "@/server/notify";
import { enquiryInclude, enquiryView } from "@/server/views";

export const POST = route<RouteContext<"/api/v1/businesses/[businessId]/enquiries/[enquiryId]/decline">>(async (request, context) => {
  const auth = await requireUser(request);
  const params = await context.params;
  const { businessId, business } = await requireMembership(auth.user.id, params.businessId, "MANAGER");
  const id = uuidParam(params.enquiryId);
  const input = await readJson(request, requiredReasonSchema);
  const enquiry = await db().enquiry.findFirst({ where: { id, businessId }, include: { conversation: { select: { id: true } } } });
  if (!enquiry) throw notFound("Lead not found.");
  if (!["NEW", "VIEWED", "RESPONDED", "QUOTED"].includes(enquiry.status)) throw conflict("This lead can no longer be declined.", "INVALID_TRANSITION");
  const updated = await db().$transaction(async (tx) => {
    await tx.enquiry.update({ where: { id }, data: { status: "DECLINED", declinedReason: input.reason } });
    await tx.quotation.updateMany({ where: { enquiryId: id, status: { in: ["DRAFT", "SENT"] } }, data: { status: "WITHDRAWN" } });
    if (enquiry.conversation) {
      const message = await tx.message.create({ data: { conversationId: enquiry.conversation.id, senderSide: "SYSTEM", body: `${business.displayName} is unable to take this enquiry. Reason: ${input.reason}` } });
      await tx.conversation.update({ where: { id: enquiry.conversation.id }, data: { lastMessageAt: message.createdAt } });
    }
    await notifyUser(enquiry.consumerUserId, { app: "CONSUMER", type: "ENQUIRY_DECLINED", title: business.displayName, body: "The vendor is unable to take your enquiry.", data: { enquiryId: id } }, tx);
    return tx.enquiry.findUniqueOrThrow({ where: { id }, include: enquiryInclude });
  });
  return json(enquiryView(updated, true));
});

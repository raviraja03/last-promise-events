import { reasonSchema } from "@lp/contracts";
import { requireUser } from "@/server/auth/session";
import { conflict, db, json, notFound, readJson, route, uuidParam } from "@/server/http";
import { notifyBusiness } from "@/server/notify";
import { enquiryInclude, enquiryView } from "@/server/views";

export const POST = route<RouteContext<"/api/v1/enquiries/[id]/withdraw">>(async (request, context) => {
  const auth = await requireUser(request);
  const id = uuidParam((await context.params).id);
  const input = await readJson(request, reasonSchema);
  const prisma = db();
  const enquiry = await prisma.enquiry.findFirst({ where: { id, consumerUserId: auth.user.id }, include: { conversation: { select: { id: true } } } });
  if (!enquiry) throw notFound("Enquiry not found.");
  if (["BOOKED", "DECLINED", "WITHDRAWN", "CLOSED"].includes(enquiry.status)) throw conflict("This enquiry can no longer be withdrawn.", "INVALID_TRANSITION");
  const updated = await prisma.$transaction(async (tx) => {
    await tx.enquiry.update({ where: { id }, data: { status: "WITHDRAWN" } });
    await tx.quotation.updateMany({ where: { enquiryId: id, status: { in: ["DRAFT", "SENT"] } }, data: { status: "WITHDRAWN" } });
    if (enquiry.conversation) {
      await tx.message.create({ data: { conversationId: enquiry.conversation.id, senderSide: "SYSTEM", body: `The customer withdrew this enquiry.${input.reason ? ` Reason: ${input.reason}` : ""}` } });
      await tx.conversation.update({ where: { id: enquiry.conversation.id }, data: { lastMessageAt: new Date() } });
    }
    await notifyBusiness(enquiry.businessId, { type: "ENQUIRY_WITHDRAWN", title: "Enquiry withdrawn", body: `Enquiry ${enquiry.reference} was withdrawn by the customer.`, data: { enquiryId: id } }, tx);
    return tx.enquiry.findUniqueOrThrow({ where: { id }, include: enquiryInclude });
  });
  return json(enquiryView(updated, false));
});

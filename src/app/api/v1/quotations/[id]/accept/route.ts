import { requireUser } from "@/server/auth/session";
import { conflict, db, HttpError, json, notFound, route, uuidParam } from "@/server/http";
import { audit, notifyBusiness } from "@/server/notify";
import { newReference } from "@/server/references";
import { bookingInclude, bookingView } from "@/server/views";

/** Accepting a sent quotation creates a booking that the vendor then confirms. Safe to retry. */
export const POST = route<RouteContext<"/api/v1/quotations/[id]/accept">>(async (request, context) => {
  const auth = await requireUser(request, { verified: true });
  const id = uuidParam((await context.params).id);
  const prisma = db();
  const quotation = await prisma.quotation.findFirst({ where: { id, consumerUserId: auth.user.id, status: { not: "DRAFT" } }, include: { enquiry: { include: { event: true, conversation: { select: { id: true } } } }, booking: { include: bookingInclude }, business: { select: { displayName: true } } } });
  if (!quotation) throw notFound("Quotation not found.");
  if (quotation.status === "ACCEPTED" && quotation.booking) return json(bookingView(quotation.booking, true), 200);
  if (quotation.status !== "SENT") throw conflict("This quotation can no longer be accepted.", "INVALID_TRANSITION");
  if (quotation.validUntil && quotation.validUntil.toISOString().slice(0, 10) < new Date().toISOString().slice(0, 10)) {
    await prisma.quotation.update({ where: { id }, data: { status: "EXPIRED" } });
    throw new HttpError(409, "QUOTATION_EXPIRED", "This quotation has expired. Ask the vendor for a new one.");
  }
  if (["WITHDRAWN", "CLOSED", "DECLINED"].includes(quotation.enquiry.status)) throw conflict("This enquiry is closed.", "INVALID_TRANSITION");

  const booking = await prisma.$transaction(async (tx) => {
    const claimed = await tx.quotation.updateMany({ where: { id, status: "SENT" }, data: { status: "ACCEPTED", respondedAt: new Date() } });
    if (claimed.count !== 1) throw conflict("This quotation was just changed. Refresh and try again.");
    const created = await tx.booking.create({
      data: {
        reference: newReference("BKG"), quotationId: id, eventId: quotation.enquiry.eventId, businessId: quotation.businessId, consumerUserId: auth.user.id,
        status: "PENDING_VENDOR_CONFIRMATION", serviceDate: quotation.enquiry.event.eventDate, totalMinor: quotation.totalMinor, currency: quotation.currency,
        history: { create: { toStatus: "PENDING_VENDOR_CONFIRMATION", changedByUserId: auth.user.id, changedBySide: "CONSUMER" } },
      },
    });
    await tx.enquiry.update({ where: { id: quotation.enquiryId }, data: { status: "BOOKED" } });
    if (quotation.enquiry.conversation) {
      const message = await tx.message.create({ data: { conversationId: quotation.enquiry.conversation.id, senderSide: "SYSTEM", body: `The customer accepted quotation ${quotation.reference}. Booking ${created.reference} is waiting for the vendor's confirmation.` } });
      await tx.conversation.update({ where: { id: quotation.enquiry.conversation.id }, data: { lastMessageAt: message.createdAt } });
    }
    await notifyBusiness(quotation.businessId, { type: "QUOTATION_ACCEPTED", title: "Quotation accepted", body: `${quotation.reference} was accepted. Confirm booking ${created.reference}.`, data: { bookingId: created.id } }, tx);
    await audit({ actorUserId: auth.user.id, actorType: "USER", action: "quotation.accepted", entityType: "quotation", entityId: id, metadata: { bookingId: created.id } }, tx);
    return tx.booking.findUniqueOrThrow({ where: { id: created.id }, include: bookingInclude });
  });
  return json(bookingView(booking, true), 201);
});

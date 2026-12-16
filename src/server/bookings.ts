import "server-only";
import { nextBookingStatus, type BookingAction, type BookingActor, type BookingStatus } from "@/server/domain/bookings";
import { conflict, db, HttpError } from "@/server/http";
import { audit, notifyAdmins, notifyBusiness, notifyUser } from "@/server/notify";
import { bookingInclude } from "@/server/views";

const today = () => new Date().toISOString().slice(0, 10);

/** Applies one state-machine transition with its side effects in a single transaction. Caller has authorised the actor. */
export async function transitionBooking(bookingId: string, actor: BookingActor, action: BookingAction, userId: string, reason?: string) {
  const prisma = db();
  const booking = await prisma.booking.findUniqueOrThrow({ where: { id: bookingId }, include: { business: { select: { displayName: true } }, event: { select: { title: true } } } });
  const serviceDate = booking.serviceDate?.toISOString().slice(0, 10) ?? null;
  const next = nextBookingStatus(actor, action, booking.status as BookingStatus, { reason, serviceDate, today: today() });
  if (!next.ok) throw new HttpError(409, "INVALID_TRANSITION", next.error);

  const updated = await prisma.$transaction(async (tx) => {
    const claimed = await tx.booking.updateMany({ where: { id: bookingId, status: booking.status }, data: { status: next.to, cancelledReason: next.to.startsWith("CANCELLED") ? reason : undefined } });
    if (claimed.count !== 1) throw conflict("This booking was just changed. Refresh and try again.");
    await tx.bookingStatusHistory.create({ data: { bookingId, fromStatus: booking.status, toStatus: next.to, changedByUserId: userId, changedBySide: actor, reason: reason || null } });
    const conversation = await tx.conversation.findUnique({ where: { enquiryId: (await tx.quotation.findUniqueOrThrow({ where: { id: booking.quotationId }, select: { enquiryId: true } })).enquiryId }, select: { id: true, enquiryId: true } });
    const systemMessage = async (body: string) => {
      if (!conversation) return;
      const message = await tx.message.create({ data: { conversationId: conversation.id, senderSide: "SYSTEM", body } });
      await tx.conversation.update({ where: { id: conversation.id }, data: { lastMessageAt: message.createdAt } });
    };

    if (next.to === "CONFIRMED") {
      if (booking.serviceDate) await tx.availabilityBlock.create({ data: { businessId: booking.businessId, startsOn: booking.serviceDate, endsOn: booking.serviceDate, kind: "BOOKED", bookingId, createdByUserId: userId } });
      await tx.event.update({ where: { id: booking.eventId }, data: { status: "BOOKED" } });
      await systemMessage(`${booking.business.displayName} confirmed booking ${booking.reference}.`);
      await notifyUser(booking.consumerUserId, { app: "CONSUMER", type: "BOOKING_CONFIRMED", title: "Booking confirmed", body: `${booking.business.displayName} confirmed your booking for ${booking.event.title}.`, data: { bookingId } }, tx);
    } else if (next.to === "COMPLETED") {
      await systemMessage(`Booking ${booking.reference} was marked as completed.`);
      await notifyUser(booking.consumerUserId, { app: "CONSUMER", type: "BOOKING_COMPLETED", title: "How did it go?", body: `Leave a review for ${booking.business.displayName}.`, data: { bookingId } }, tx);
    } else {
      // Cancelled by either side: free the date, close the enquiry, reopen the event if nothing else is booked.
      await tx.availabilityBlock.deleteMany({ where: { bookingId } });
      if (conversation) await tx.enquiry.update({ where: { id: conversation.enquiryId }, data: { status: "CLOSED" } });
      const otherActive = await tx.booking.count({ where: { eventId: booking.eventId, id: { not: bookingId }, status: { in: ["PENDING_VENDOR_CONFIRMATION", "CONFIRMED"] } } });
      if (!otherActive) await tx.event.updateMany({ where: { id: booking.eventId, status: "BOOKED" }, data: { status: "PLANNING" } });
      await systemMessage(`Booking ${booking.reference} was cancelled by the ${actor === "CONSUMER" ? "customer" : "vendor"}. Reason: ${reason}`);
      if (actor === "CONSUMER") {
        await notifyBusiness(booking.businessId, { type: "BOOKING_CANCELLED", title: "Booking cancelled", body: `The customer cancelled ${booking.reference}.`, data: { bookingId } }, tx);
      } else {
        await notifyUser(booking.consumerUserId, { app: "CONSUMER", type: "BOOKING_CANCELLED", title: "Booking cancelled", body: `${booking.business.displayName} cancelled your booking. Reason: ${reason}`, data: { bookingId } }, tx);
      }
    }
    await audit({ actorUserId: userId, actorType: "USER", action: `booking.${action}`, entityType: "booking", entityId: bookingId, metadata: { from: booking.status, to: next.to, side: actor } }, tx);
    return tx.booking.findUniqueOrThrow({ where: { id: bookingId }, include: bookingInclude });
  });

  if (actor === "BUSINESS" && next.to === "CANCELLED_BY_VENDOR") {
    await notifyAdmins(`Vendor cancelled booking ${booking.reference}`, `${booking.business.displayName} ${action === "decline" ? "declined" : "cancelled"} booking ${booking.reference} (${booking.event.title}).\nReason: ${reason}\n\nReview it in the admin area if follow-up is needed.`);
  }
  return updated;
}

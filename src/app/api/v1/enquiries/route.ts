import { createEnquirySchema, enquiryStatuses, pageQuerySchema } from "@lp/contracts";
import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { listedBusinessWhere } from "@/server/authz";
import { conflict, cursorArgs, db, HttpError, json, notFound, page, query, readJson, route } from "@/server/http";
import { idempotencyHash } from "@/server/idempotency";
import { notifyBusiness } from "@/server/notify";
import { newReference } from "@/server/references";
import { rateLimit } from "@/server/request";
import { enquiryInclude, enquiryView } from "@/server/views";

const listSchema = pageQuerySchema.extend({ eventId: z.uuid().optional(), status: z.enum(enquiryStatuses).optional() });

export const GET = route(async (request) => {
  const auth = await requireUser(request);
  const q = query(request, listSchema);
  const rows = await db().enquiry.findMany({
    where: { consumerUserId: auth.user.id, ...(q.eventId ? { eventId: q.eventId } : {}), ...(q.status ? { status: q.status } : {}) },
    include: enquiryInclude,
    orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
    ...cursorArgs(q.cursor, q.limit),
  });
  const result = page(rows, q.limit);
  return json({ items: result.items.map((e) => enquiryView(e, false)), nextCursor: result.nextCursor });
});

export const POST = route(async (request) => {
  const auth = await requireUser(request, { verified: true });
  const keyHash = idempotencyHash(request, "enquiry", auth.user.id);
  const input = await readJson(request, createEnquirySchema);
  const prisma = db();

  const replay = await prisma.enquiry.findUnique({ where: { idempotencyKeyHash: keyHash }, include: enquiryInclude });
  if (replay) return json(enquiryView(replay, false), 200);
  await rateLimit(`enquiry:${auth.user.id}`, 20, 3600);

  const [event, business] = await Promise.all([
    prisma.event.findFirst({ where: { id: input.eventId, ownerUserId: auth.user.id } }),
    prisma.business.findFirst({ where: { id: input.businessId, ...listedBusinessWhere }, select: { id: true, displayName: true } }),
  ]);
  if (!event) throw notFound("Event not found.");
  if (!business) throw notFound("Vendor not found.");
  if (event.status === "CANCELLED" || event.status === "COMPLETED") throw conflict("This event is no longer open for enquiries.");
  if (input.vendorServiceId) {
    const service = await prisma.vendorService.count({ where: { id: input.vendorServiceId, businessId: business.id, status: "PUBLISHED" } });
    if (!service) throw notFound("Service not found.");
  }
  const existing = await prisma.enquiry.findUnique({ where: { eventId_businessId: { eventId: event.id, businessId: business.id } }, select: { id: true } });
  if (existing) throw new HttpError(409, "ALREADY_EXISTS", "You have already contacted this vendor about this event.", { existingId: [existing.id] });

  const enquiry = await prisma.$transaction(async (tx) => {
    const created = await tx.enquiry.create({
      data: { reference: newReference("ENQ"), idempotencyKeyHash: keyHash, eventId: event.id, consumerUserId: auth.user.id, businessId: business.id, vendorServiceId: input.vendorServiceId, message: input.message },
    });
    await tx.conversation.create({
      data: { enquiryId: created.id, businessId: business.id, consumerUserId: auth.user.id, messages: { create: { senderUserId: auth.user.id, senderSide: "CONSUMER", body: input.message } } },
    });
    await notifyBusiness(business.id, { type: "ENQUIRY_RECEIVED", title: "New lead", body: `New enquiry for ${event.eventType} in ${event.city}.`, data: { enquiryId: created.id } }, tx);
    return tx.enquiry.findUniqueOrThrow({ where: { id: created.id }, include: enquiryInclude });
  });
  return json(enquiryView(enquiry, false), 201);
});

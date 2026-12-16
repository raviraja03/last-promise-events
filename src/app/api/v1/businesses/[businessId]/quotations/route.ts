import { pageQuerySchema, quotationInputSchema, quotationStatuses } from "@lp/contracts";
import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { requireMembership } from "@/server/authz";
import { conflict, cursorArgs, db, json, notFound, page, query, readJson, route } from "@/server/http";
import { quotationData } from "@/server/quotations";
import { newReference } from "@/server/references";
import { quotationInclude, quotationView } from "@/server/views";

type Ctx = RouteContext<"/api/v1/businesses/[businessId]/quotations">;
const listSchema = pageQuerySchema.extend({ enquiryId: z.uuid().optional(), status: z.enum(quotationStatuses).optional() });

export const GET = route<Ctx>(async (request, context) => {
  const auth = await requireUser(request);
  const { businessId } = await requireMembership(auth.user.id, (await context.params).businessId);
  const q = query(request, listSchema);
  const rows = await db().quotation.findMany({
    where: { businessId, ...(q.enquiryId ? { enquiryId: q.enquiryId } : {}), ...(q.status ? { status: q.status } : {}) },
    include: quotationInclude,
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    ...cursorArgs(q.cursor, q.limit),
  });
  const result = page(rows, q.limit);
  return json({ items: result.items.map(quotationView), nextCursor: result.nextCursor });
});

/** Creates a DRAFT; nothing is visible to the customer until it is sent. */
export const POST = route<Ctx>(async (request, context) => {
  const auth = await requireUser(request);
  const { businessId } = await requireMembership(auth.user.id, (await context.params).businessId, "MANAGER");
  const input = await readJson(request, quotationInputSchema);
  const prisma = db();
  const enquiry = await prisma.enquiry.findFirst({ where: { id: input.enquiryId, businessId } });
  if (!enquiry) throw notFound("Lead not found.");
  if (!["NEW", "VIEWED", "RESPONDED", "QUOTED"].includes(enquiry.status)) throw conflict("This lead is closed.", "INVALID_TRANSITION");
  const data = quotationData(input);
  const quotation = await prisma.$transaction(async (tx) => {
    const last = await tx.quotation.aggregate({ where: { enquiryId: enquiry.id }, _max: { version: true } });
    return tx.quotation.create({
      data: { ...data, items: { create: data.items }, reference: newReference("QUO"), enquiryId: enquiry.id, businessId, consumerUserId: enquiry.consumerUserId, version: (last._max.version ?? 0) + 1, createdByUserId: auth.user.id },
      include: quotationInclude,
    });
  });
  return json(quotationView(quotation), 201);
});

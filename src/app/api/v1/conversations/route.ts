import type { ConversationView } from "@lp/contracts";
import { pageQuerySchema } from "@lp/contracts";
import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { requireMembership } from "@/server/authz";
import { unreadCount } from "@/server/conversations";
import { cursorArgs, db, json, page, query, route } from "@/server/http";
import { firstName } from "@/server/views";
import { mediaPath } from "@/server/storage";

const listSchema = pageQuerySchema.extend({ businessId: z.uuid().optional() });

/** Consumer inbox by default; `?businessId=` lists a business's inbox for its members (Partner app). */
export const GET = route(async (request) => {
  const auth = await requireUser(request);
  const q = query(request, listSchema);
  if (q.businessId) await requireMembership(auth.user.id, q.businessId);
  const side = q.businessId ? "BUSINESS" : "CONSUMER";
  const rows = await db().conversation.findMany({
    where: q.businessId ? { businessId: q.businessId } : { consumerUserId: auth.user.id },
    include: {
      business: { select: { id: true, displayName: true, logoMediaId: true } },
      consumer: { select: { profile: { select: { fullName: true } } } },
      enquiry: { select: { reference: true, event: { select: { title: true } } } },
      messages: { orderBy: { createdAt: "desc" }, take: 1 },
    },
    orderBy: [{ lastMessageAt: "desc" }, { id: "asc" }],
    ...cursorArgs(q.cursor, q.limit),
  });
  const result = page(rows, q.limit);
  const items: ConversationView[] = await Promise.all(result.items.map(async (c) => ({
    id: c.id,
    enquiryId: c.enquiryId,
    enquiryReference: c.enquiry.reference,
    business: { id: c.business.id, displayName: c.business.displayName, logoUrl: mediaPath(c.business.logoMediaId) },
    consumerFirstName: firstName(c.consumer.profile?.fullName),
    eventTitle: c.enquiry.event.title,
    lastMessage: c.messages[0] ? { body: c.messages[0].body, createdAt: c.messages[0].createdAt.toISOString(), senderSide: c.messages[0].senderSide as "CONSUMER" | "BUSINESS" | "SYSTEM" } : null,
    lastMessageAt: c.lastMessageAt.toISOString(),
    unreadCount: await unreadCount(c.id, auth.user.id, side),
  })));
  return json({ items, nextCursor: result.nextCursor });
});

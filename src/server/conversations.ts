import "server-only";
import { db, notFound, uuidParam } from "@/server/http";

/** Loads a conversation the user takes part in, as the consumer or as an active member of the business. */
export async function conversationForUser(conversationId: string, userId: string) {
  uuidParam(conversationId);
  const conversation = await db().conversation.findUnique({
    where: { id: conversationId },
    include: { enquiry: { select: { id: true, status: true, reference: true } }, business: { select: { id: true, displayName: true } } },
  });
  if (!conversation) throw notFound();
  if (conversation.consumerUserId === userId) return { conversation, side: "CONSUMER" as const };
  const member = await db().businessMember.count({ where: { businessId: conversation.businessId, userId, status: "ACTIVE" } });
  if (!member) throw notFound();
  return { conversation, side: "BUSINESS" as const };
}

export async function unreadCount(conversationId: string, userId: string, side: "CONSUMER" | "BUSINESS") {
  const read = await db().conversationRead.findUnique({ where: { conversationId_userId: { conversationId, userId } } });
  return db().message.count({ where: { conversationId, senderSide: { not: side }, ...(read ? { createdAt: { gt: read.lastReadAt } } : {}) } });
}

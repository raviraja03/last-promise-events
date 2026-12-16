import { requireUser } from "@/server/auth/session";
import { conversationForUser } from "@/server/conversations";
import { db, noContent, route } from "@/server/http";

export const POST = route<RouteContext<"/api/v1/conversations/[id]/read">>(async (request, context) => {
  const auth = await requireUser(request);
  const { conversation } = await conversationForUser((await context.params).id, auth.user.id);
  const now = new Date();
  await db().conversationRead.upsert({ where: { conversationId_userId: { conversationId: conversation.id, userId: auth.user.id } }, update: { lastReadAt: now }, create: { conversationId: conversation.id, userId: auth.user.id, lastReadAt: now } });
  return noContent();
});

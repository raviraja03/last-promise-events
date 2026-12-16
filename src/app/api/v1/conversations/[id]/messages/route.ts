import type { MessageView } from "@lp/contracts";
import { pageQuerySchema, sendMessageSchema } from "@lp/contracts";
import { requireUser } from "@/server/auth/session";
import { conversationForUser } from "@/server/conversations";
import { conflict, cursorArgs, db, json, page, query, readJson, route } from "@/server/http";
import { notifyBusiness, notifyUser } from "@/server/notify";
import { rateLimit } from "@/server/request";
import { firstName } from "@/server/views";

type Ctx = RouteContext<"/api/v1/conversations/[id]/messages">;

const toView = (userId: string, businessName: string) => (m: { id: string; body: string; senderSide: string; senderUserId: string | null; createdAt: Date; sender: { profile: { fullName: string } | null } | null }): MessageView => ({
  id: m.id,
  body: m.body,
  senderSide: m.senderSide as MessageView["senderSide"],
  senderName: m.senderSide === "BUSINESS" ? businessName : m.senderSide === "SYSTEM" ? "LAST PROMISE" : firstName(m.sender?.profile?.fullName),
  mine: m.senderUserId === userId,
  createdAt: m.createdAt.toISOString(),
});

const senderInclude = { sender: { select: { profile: { select: { fullName: true } } } } } as const;

/** Newest first; the app reverses for display. */
export const GET = route<Ctx>(async (request, context) => {
  const auth = await requireUser(request);
  const { conversation } = await conversationForUser((await context.params).id, auth.user.id);
  const q = query(request, pageQuerySchema);
  const rows = await db().message.findMany({ where: { conversationId: conversation.id }, include: senderInclude, orderBy: [{ createdAt: "desc" }, { id: "asc" }], ...cursorArgs(q.cursor, q.limit) });
  const result = page(rows, q.limit);
  return json({ items: result.items.map(toView(auth.user.id, conversation.business.displayName)), nextCursor: result.nextCursor });
});

export const POST = route<Ctx>(async (request, context) => {
  const auth = await requireUser(request);
  const { conversation, side } = await conversationForUser((await context.params).id, auth.user.id);
  const input = await readJson(request, sendMessageSchema);
  if (["WITHDRAWN", "CLOSED"].includes(conversation.enquiry.status)) throw conflict("This conversation is closed.");
  await rateLimit(`message:${auth.user.id}`, 60, 600);
  const message = await db().$transaction(async (tx) => {
    const created = await tx.message.create({ data: { conversationId: conversation.id, senderUserId: auth.user.id, senderSide: side, body: input.body }, include: senderInclude });
    await tx.conversation.update({ where: { id: conversation.id }, data: { lastMessageAt: created.createdAt } });
    await tx.conversationRead.upsert({ where: { conversationId_userId: { conversationId: conversation.id, userId: auth.user.id } }, update: { lastReadAt: created.createdAt }, create: { conversationId: conversation.id, userId: auth.user.id, lastReadAt: created.createdAt } });
    if (side === "BUSINESS") {
      if (["NEW", "VIEWED"].includes(conversation.enquiry.status)) await tx.enquiry.update({ where: { id: conversation.enquiry.id }, data: { status: "RESPONDED" } });
      await notifyUser(conversation.consumerUserId, { app: "CONSUMER", type: "MESSAGE_RECEIVED", title: conversation.business.displayName, body: input.body.slice(0, 140), data: { conversationId: conversation.id } }, tx);
    } else {
      await notifyBusiness(conversation.businessId, { type: "MESSAGE_RECEIVED", title: "New message", body: input.body.slice(0, 140), data: { conversationId: conversation.id } }, tx);
    }
    return created;
  });
  return json(toView(auth.user.id, conversation.business.displayName)(message), 201);
});

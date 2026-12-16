import type { NotificationView } from "@lp/contracts";
import { appNames, pageQuerySchema } from "@lp/contracts";
import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { cursorArgs, db, json, page, query, route } from "@/server/http";

const listSchema = pageQuerySchema.extend({ app: z.enum(appNames) });

export const GET = route(async (request) => {
  const auth = await requireUser(request);
  const q = query(request, listSchema);
  const [rows, unread] = await Promise.all([
    db().notification.findMany({ where: { userId: auth.user.id, app: q.app }, orderBy: [{ createdAt: "desc" }, { id: "asc" }], ...cursorArgs(q.cursor, q.limit) }),
    db().notification.count({ where: { userId: auth.user.id, app: q.app, readAt: null } }),
  ]);
  const result = page(rows, q.limit);
  const items: NotificationView[] = result.items.map((n) => ({ id: n.id, type: n.type, title: n.title, body: n.body, data: (n.data as Record<string, unknown> | null) ?? null, readAt: n.readAt?.toISOString() ?? null, createdAt: n.createdAt.toISOString() }));
  return json({ items, nextCursor: result.nextCursor, unread });
});

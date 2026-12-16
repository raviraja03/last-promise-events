import { appNames } from "@lp/contracts";
import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { db, noContent, readJson, route } from "@/server/http";

const schema = z.strictObject({ app: z.enum(appNames), ids: z.array(z.uuid()).max(100).optional() });

export const POST = route(async (request) => {
  const auth = await requireUser(request);
  const input = await readJson(request, schema);
  await db().notification.updateMany({ where: { userId: auth.user.id, app: input.app, readAt: null, ...(input.ids ? { id: { in: input.ids } } : {}) }, data: { readAt: new Date() } });
  return noContent();
});

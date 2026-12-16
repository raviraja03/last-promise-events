import { requireUser } from "@/server/auth/session";
import { db, noContent, route } from "@/server/http";

export const DELETE = route(async (request) => {
  const auth = await requireUser(request);
  await db().userSession.update({ where: { id: auth.sessionId }, data: { revokedAt: new Date() } });
  await db().pushDevice.deleteMany({ where: { sessionId: auth.sessionId } });
  return noContent();
});

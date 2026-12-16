import { changePasswordSchema } from "@lp/contracts";
import { hashPassword, verifyPassword } from "@/server/auth/password";
import { requireUser, revokeSessions } from "@/server/auth/session";
import { db, HttpError, noContent, readJson, route } from "@/server/http";
import { rateLimit } from "@/server/request";

export const POST = route(async (request) => {
  const auth = await requireUser(request);
  const input = await readJson(request, changePasswordSchema);
  await rateLimit(`change-password:${auth.user.id}`, 8, 900);
  const user = await db().user.findUniqueOrThrow({ where: { id: auth.user.id }, select: { passwordHash: true } });
  if (!(await verifyPassword(input.currentPassword, user.passwordHash))) {
    throw new HttpError(422, "VALIDATION_FAILED", "Please review the highlighted fields.", { currentPassword: ["Your current password is incorrect."] });
  }
  await db().user.update({ where: { id: auth.user.id }, data: { passwordHash: await hashPassword(input.newPassword) } });
  await revokeSessions(auth.user.id, { except: auth.sessionId });
  return noContent();
});

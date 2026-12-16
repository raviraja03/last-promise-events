import { resetPasswordSchema } from "@lp/contracts";
import { consumeCode } from "@/server/auth/codes";
import { hashPassword } from "@/server/auth/password";
import { revokeSessions } from "@/server/auth/session";
import { db, noContent, readJson, route } from "@/server/http";
import { audit } from "@/server/notify";
import { clientIpHash, rateLimit } from "@/server/request";

export const POST = route(async (request) => {
  const input = await readJson(request, resetPasswordSchema);
  await rateLimit(`reset:${clientIpHash(request)}`, 30, 900);
  const user = await db().user.findUnique({ where: { email: input.email }, select: { id: true, status: true, emailVerifiedAt: true } });
  await consumeCode(user?.status === "ACTIVE" ? user.id : null, "PASSWORD_RESET", input.code);
  // Receiving the code proves control of the mailbox, so the email counts as verified too.
  await db().user.update({ where: { id: user!.id }, data: { passwordHash: await hashPassword(input.newPassword), emailVerifiedAt: user!.emailVerifiedAt ?? new Date() } });
  await revokeSessions(user!.id);
  await audit({ actorUserId: user!.id, actorType: "USER", action: "user.password_reset", entityType: "user", entityId: user!.id });
  return noContent();
});

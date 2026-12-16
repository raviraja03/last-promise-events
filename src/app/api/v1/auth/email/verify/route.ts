import { verifyEmailSchema } from "@lp/contracts";
import { consumeCode } from "@/server/auth/codes";
import { db, noContent, readJson, route } from "@/server/http";
import { clientIpHash, rateLimit } from "@/server/request";

export const POST = route(async (request) => {
  const input = await readJson(request, verifyEmailSchema);
  await rateLimit(`verify:${clientIpHash(request)}`, 30, 900);
  const user = await db().user.findUnique({ where: { email: input.email }, select: { id: true, status: true, emailVerifiedAt: true } });
  if (user?.emailVerifiedAt) return noContent();
  await consumeCode(user?.status === "ACTIVE" ? user.id : null, "EMAIL_VERIFY", input.code);
  await db().user.update({ where: { id: user!.id }, data: { emailVerifiedAt: new Date() } });
  return noContent();
});

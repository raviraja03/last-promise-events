import { loginSchema } from "@lp/contracts";
import { buildMe } from "@/server/auth/me";
import { DUMMY_HASH, verifyPassword } from "@/server/auth/password";
import { createSession } from "@/server/auth/session";
import { db, HttpError, json, readJson, route } from "@/server/http";
import { clientIpHash, rateLimit } from "@/server/request";

export const POST = route(async (request) => {
  const input = await readJson(request, loginSchema);
  await rateLimit(`login:${clientIpHash(request)}`, 30, 900);
  await rateLimit(`login-email:${input.email}`, 8, 900);

  const user = await db().user.findUnique({ where: { email: input.email }, select: { id: true, passwordHash: true, status: true } });
  const valid = await verifyPassword(input.password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !valid || user.status !== "ACTIVE") {
    throw new HttpError(401, "INVALID_CREDENTIALS", "Email or password is incorrect.");
  }
  const { token, expiresAt } = await createSession(user.id, input.app, { deviceName: input.deviceName, platform: input.platform });
  await db().user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  return json({ token, expiresAt: expiresAt.toISOString(), me: await buildMe(user.id) }, 201);
});

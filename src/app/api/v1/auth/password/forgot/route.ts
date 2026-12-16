import { emailOnlySchema } from "@lp/contracts";
import { issueCode } from "@/server/auth/codes";
import { assertEmailAvailable, sendEmail } from "@/server/email";
import { db, json, readJson, route } from "@/server/http";
import { clientIpHash, rateLimit } from "@/server/request";

export const POST = route(async (request) => {
  const input = await readJson(request, emailOnlySchema);
  assertEmailAvailable();
  await rateLimit(`forgot:${clientIpHash(request)}`, 10, 3600);
  await rateLimit(`forgot-email:${input.email}`, 3, 900);
  const user = await db().user.findUnique({ where: { email: input.email }, select: { id: true, status: true } });
  if (user?.status === "ACTIVE") {
    const { code, ttlMinutes } = await issueCode(user.id, "PASSWORD_RESET");
    await sendEmail({ to: input.email, subject: "Reset your LAST PROMISE password", text: `Your password reset code is ${code}. It expires in ${ttlMinutes} minutes.\n\nIf you did not ask to reset your password, ignore this email; your password stays the same.` });
  }
  return json({ sent: true }, 202);
});

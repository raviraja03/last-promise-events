import { emailOnlySchema } from "@lp/contracts";
import { issueCode } from "@/server/auth/codes";
import { assertEmailAvailable, sendEmail } from "@/server/email";
import { db, json, readJson, route } from "@/server/http";
import { clientIpHash, rateLimit } from "@/server/request";

export const POST = route(async (request) => {
  const input = await readJson(request, emailOnlySchema);
  assertEmailAvailable();
  await rateLimit(`resend:${clientIpHash(request)}`, 10, 3600);
  await rateLimit(`resend-email:${input.email}`, 3, 900);
  const user = await db().user.findUnique({ where: { email: input.email }, select: { id: true, status: true, emailVerifiedAt: true } });
  if (user && user.status === "ACTIVE" && !user.emailVerifiedAt) {
    const { code, ttlMinutes } = await issueCode(user.id, "EMAIL_VERIFY");
    await sendEmail({ to: input.email, subject: "Your LAST PROMISE verification code", text: `Your LAST PROMISE verification code is ${code}. It expires in ${ttlMinutes} minutes.` });
  }
  return json({ sent: true }, 202);
});

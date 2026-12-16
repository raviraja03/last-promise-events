import { registerSchema } from "@lp/contracts";
import { issueCode } from "@/server/auth/codes";
import { hashPassword } from "@/server/auth/password";
import { assertEmailAvailable, sendEmail } from "@/server/email";
import { db, json, readJson, route } from "@/server/http";
import { audit } from "@/server/notify";
import { clientIpHash, rateLimit } from "@/server/request";

const verificationEmail = (code: string, minutes: number) =>
  `Your LAST PROMISE verification code is ${code}.\n\nEnter it in the app to confirm your email address. It expires in ${minutes} minutes.\n\nIf you did not create an account, you can ignore this email.`;

export const POST = route(async (request) => {
  const input = await readJson(request, registerSchema);
  assertEmailAvailable();
  await rateLimit(`register:${clientIpHash(request)}`, 10, 3600);
  await rateLimit(`register-email:${input.email}`, 5, 3600);

  const prisma = db();
  const existing = await prisma.user.findUnique({ where: { email: input.email }, select: { id: true, status: true, emailVerifiedAt: true } });
  if (existing) {
    // Same response either way, so the endpoint does not reveal which emails have accounts.
    if (existing.status === "ACTIVE" && !existing.emailVerifiedAt) {
      const { code, ttlMinutes } = await issueCode(existing.id, "EMAIL_VERIFY");
      await sendEmail({ to: input.email, subject: "Your LAST PROMISE verification code", text: verificationEmail(code, ttlMinutes) });
    } else if (existing.status === "ACTIVE") {
      await sendEmail({ to: input.email, subject: "Sign-in help for LAST PROMISE", text: "Someone tried to create a LAST PROMISE account with this email address, but you already have one.\n\nSign in with your password, or use \"Forgot password\" in the app to reset it." });
    }
    return json({ verificationRequired: true }, 202);
  }

  const passwordHash = await hashPassword(input.password);
  let userId: string;
  try {
    const user = await prisma.user.create({
      data: { email: input.email, passwordHash, phone: input.phone, profile: { create: { fullName: input.fullName } } },
      select: { id: true },
    });
    userId = user.id;
  } catch {
    return json({ verificationRequired: true }, 202); // concurrent registration of the same email
  }
  await audit({ actorUserId: userId, actorType: "USER", action: "user.registered", entityType: "user", entityId: userId });
  const { code, ttlMinutes } = await issueCode(userId, "EMAIL_VERIFY");
  await sendEmail({ to: input.email, subject: "Your LAST PROMISE verification code", text: verificationEmail(code, ttlMinutes) });
  return json({ verificationRequired: true }, 202);
});

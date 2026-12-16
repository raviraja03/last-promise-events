import { randomBytes } from "node:crypto";
import { deleteAccountSchema, updateMeSchema } from "@lp/contracts";
import { buildMe } from "@/server/auth/me";
import { hashPassword, verifyPassword } from "@/server/auth/password";
import { requireUser } from "@/server/auth/session";
import { db, HttpError, json, noContent, readJson, route } from "@/server/http";
import { audit } from "@/server/notify";
import { rateLimit } from "@/server/request";

export const GET = route(async (request) => {
  const auth = await requireUser(request);
  return json(await buildMe(auth.user.id));
});

export const PATCH = route(async (request) => {
  const auth = await requireUser(request);
  const input = await readJson(request, updateMeSchema);
  const prisma = db();
  await prisma.$transaction(async (tx) => {
    if (input.phone !== undefined) await tx.user.update({ where: { id: auth.user.id }, data: { phone: input.phone || null } });
    const profile = { fullName: input.fullName, city: input.city === undefined ? undefined : input.city || null, preferredContactMethod: input.preferredContactMethod };
    await tx.userProfile.upsert({ where: { userId: auth.user.id }, update: profile, create: { userId: auth.user.id, ...profile, fullName: input.fullName ?? "" } });
  });
  return json(await buildMe(auth.user.id));
});

/** Account deletion (required by the App Store and Play Store for apps with sign-up). */
export const DELETE = route(async (request) => {
  const auth = await requireUser(request);
  const input = await readJson(request, deleteAccountSchema);
  await rateLimit(`delete-account:${auth.user.id}`, 5, 900);
  const prisma = db();
  const user = await prisma.user.findUniqueOrThrow({ where: { id: auth.user.id }, select: { passwordHash: true } });
  if (!(await verifyPassword(input.password, user.passwordHash))) {
    throw new HttpError(422, "VALIDATION_FAILED", "Please review the highlighted fields.", { password: ["Your password is incorrect."] });
  }
  const scrambled = await hashPassword(randomBytes(32).toString("base64url"));
  await prisma.$transaction(async (tx) => {
    const owned = await tx.businessMember.findMany({ where: { userId: auth.user.id, status: "ACTIVE", role: "OWNER" }, select: { businessId: true } });
    for (const { businessId } of owned) {
      const otherOwners = await tx.businessMember.count({ where: { businessId, status: "ACTIVE", role: "OWNER", userId: { not: auth.user.id } } });
      if (otherOwners === 0) await tx.business.update({ where: { id: businessId }, data: { status: "ARCHIVED", publishedAt: null } });
    }
    await tx.businessMember.updateMany({ where: { userId: auth.user.id }, data: { status: "REMOVED" } });
    await tx.userSession.updateMany({ where: { userId: auth.user.id, revokedAt: null }, data: { revokedAt: new Date() } });
    await tx.pushDevice.deleteMany({ where: { userId: auth.user.id } });
    await tx.savedBusiness.deleteMany({ where: { userId: auth.user.id } });
    await tx.authToken.deleteMany({ where: { userId: auth.user.id } });
    await tx.userProfile.updateMany({ where: { userId: auth.user.id }, data: { fullName: "Deleted user", city: null, marketingOptIn: false } });
    await tx.user.update({ where: { id: auth.user.id }, data: { email: `deleted+${auth.user.id}@invalid.lastpromise`, phone: null, passwordHash: scrambled, status: "DELETED", deletedAt: new Date() } });
    await audit({ actorUserId: auth.user.id, actorType: "USER", action: "user.deleted", entityType: "user", entityId: auth.user.id }, tx);
  });
  return noContent();
});

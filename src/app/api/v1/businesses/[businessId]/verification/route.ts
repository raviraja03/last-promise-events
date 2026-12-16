import type { VerificationView } from "@lp/contracts";
import { submitVerificationSchema } from "@lp/contracts";
import { requireUser } from "@/server/auth/session";
import { requireMembership } from "@/server/authz";
import { conflict, db, HttpError, json, readJson, route } from "@/server/http";
import { audit, notifyAdmins } from "@/server/notify";

type Ctx = RouteContext<"/api/v1/businesses/[businessId]/verification">;

async function view(businessId: string): Promise<VerificationView> {
  const business = await db().business.findUniqueOrThrow({ where: { id: businessId }, select: { verificationStatus: true } });
  const latest = await db().businessVerification.findFirst({ where: { businessId }, orderBy: { createdAt: "desc" }, include: { documents: true } });
  return {
    status: business.verificationStatus as VerificationView["status"],
    latest: latest && { id: latest.id, status: latest.status, notes: latest.notes, decisionReason: latest.decisionReason, createdAt: latest.createdAt.toISOString(), reviewedAt: latest.reviewedAt?.toISOString() ?? null, documents: latest.documents.map((d) => ({ documentType: d.documentType, mediaId: d.mediaId })) },
  };
}

export const GET = route<Ctx>(async (request, context) => {
  const auth = await requireUser(request);
  const { businessId } = await requireMembership(auth.user.id, (await context.params).businessId);
  return json(await view(businessId));
});

/** The owner submits documents; only a platform admin can decide (website /admin/vendors). */
export const POST = route<Ctx>(async (request, context) => {
  const auth = await requireUser(request, { verified: true });
  const { businessId, business } = await requireMembership(auth.user.id, (await context.params).businessId, "OWNER");
  const input = await readJson(request, submitVerificationSchema);
  if (business.verificationStatus === "PENDING") throw conflict("Your documents are already being reviewed.");
  if (business.verificationStatus === "VERIFIED") throw conflict("This business is already verified.");
  const prisma = db();
  const mediaIds = input.documents.map((d) => d.mediaId);
  const owned = await prisma.mediaAsset.count({ where: { id: { in: mediaIds }, businessId, purpose: "VERIFICATION_DOCUMENT" } });
  if (owned !== new Set(mediaIds).size) throw new HttpError(422, "VALIDATION_FAILED", "Please review the highlighted fields.", { documents: ["Upload each document again."] });
  await prisma.$transaction(async (tx) => {
    const verification = await tx.businessVerification.create({ data: { businessId, submittedByUserId: auth.user.id, notes: input.notes, documents: { create: input.documents.map((d) => ({ mediaId: d.mediaId, documentType: d.documentType })) } } });
    await tx.business.update({ where: { id: businessId }, data: { verificationStatus: "PENDING" } });
    await audit({ actorUserId: auth.user.id, actorType: "USER", action: "business.verification_submitted", entityType: "business", entityId: businessId, metadata: { verificationId: verification.id } }, tx);
  });
  await notifyAdmins(`Vendor verification: ${business.displayName}`, `${business.displayName} (${business.city}) submitted ${input.documents.length} document(s) for verification.\nReview it at /admin/vendors.`);
  return json(await view(businessId), 201);
});

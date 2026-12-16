import "server-only";
import { z } from "zod";
import { conflict, db, notFound } from "@/server/http";
import { audit, notifyBusiness, notifyUser } from "@/server/notify";

export const verificationDecisionSchema = z.discriminatedUnion("decision", [
  z.strictObject({ decision: z.literal("APPROVED"), reason: z.string().trim().max(2000).optional() }),
  z.strictObject({ decision: z.enum(["REJECTED", "RESUBMISSION_REQUIRED"]), reason: z.string().trim().min(3, "Give the vendor a reason.").max(2000) }),
]);

/** Approval lists the vendor (ACTIVE + VERIFIED + published). Only approved vendors are listed (business decision 2026-12-16). */
export async function decideVerification(verificationId: string, adminEmail: string, input: z.infer<typeof verificationDecisionSchema>) {
  const prisma = db();
  const verification = await prisma.businessVerification.findUnique({ where: { id: verificationId }, include: { business: { select: { id: true, displayName: true, publishedAt: true } } } });
  if (!verification) throw notFound("Verification not found.");
  await prisma.$transaction(async (tx) => {
    const claimed = await tx.businessVerification.updateMany({ where: { id: verificationId, status: "SUBMITTED" }, data: { status: input.decision, reviewedBy: adminEmail, reviewedAt: new Date(), decisionReason: input.reason || null } });
    if (claimed.count !== 1) throw conflict("This submission has already been decided.");
    const approved = input.decision === "APPROVED";
    await tx.business.update({
      where: { id: verification.businessId },
      data: approved
        ? { verificationStatus: "VERIFIED", status: "ACTIVE", publishedAt: verification.business.publishedAt ?? new Date() }
        : { verificationStatus: input.decision },
    });
    await notifyBusiness(verification.businessId, approved
      ? { type: "VERIFICATION_APPROVED", title: "You're verified", body: `${verification.business.displayName} is now listed on LAST PROMISE.`, data: { businessId: verification.businessId } }
      : { type: input.decision === "REJECTED" ? "VERIFICATION_REJECTED" : "VERIFICATION_RESUBMIT", title: input.decision === "REJECTED" ? "Verification not approved" : "Please resubmit documents", body: input.reason ?? "", data: { businessId: verification.businessId } }, tx);
    await audit({ actorType: "ADMIN", action: `verification.${input.decision.toLowerCase()}`, entityType: "business", entityId: verification.businessId, metadata: { verificationId, admin: adminEmail } }, tx);
  });
}

export const reviewDecisionSchema = z.strictObject({ decision: z.enum(["PUBLISHED", "HIDDEN", "REMOVED"]) });

/** Publishing (or hiding a published review) recomputes the vendor's rating from published reviews only. */
export async function moderateReview(reviewId: string, adminEmail: string, decision: z.infer<typeof reviewDecisionSchema>["decision"]) {
  const prisma = db();
  const review = await prisma.review.findUnique({ where: { id: reviewId }, include: { business: { select: { displayName: true } } } });
  if (!review) throw notFound("Review not found.");
  if (review.status === decision) return;
  await prisma.$transaction(async (tx) => {
    await tx.review.update({ where: { id: reviewId }, data: { status: decision, moderatedBy: adminEmail, moderatedAt: new Date() } });
    const stats = await tx.review.aggregate({ where: { businessId: review.businessId, status: "PUBLISHED" }, _avg: { rating: true }, _count: true });
    await tx.business.update({ where: { id: review.businessId }, data: { ratingCount: stats._count, ratingAvg: stats._avg.rating === null ? null : Math.round(stats._avg.rating * 100) / 100 } });
    if (decision === "PUBLISHED" && review.status === "PENDING_MODERATION") {
      await notifyUser(review.authorUserId, { app: "CONSUMER", type: "REVIEW_PUBLISHED", title: "Review published", body: `Your review of ${review.business.displayName} is live.`, data: { businessId: review.businessId } }, tx);
      await notifyBusiness(review.businessId, { type: "REVIEW_PUBLISHED", title: "New review", body: `You received a ${review.rating}-star review.`, data: { reviewId } }, tx);
    }
    await audit({ actorType: "ADMIN", action: `review.${decision.toLowerCase()}`, entityType: "review", entityId: reviewId, metadata: { admin: adminEmail, from: review.status } }, tx);
  });
}

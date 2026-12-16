import "server-only";
import { db, HttpError } from "@/server/http";

/** Every image in a portfolio item must be a portfolio upload of the same business. */
export async function assertPortfolioMedia(businessId: string, mediaIds: string[]) {
  if (!mediaIds.length) return;
  const count = await db().mediaAsset.count({ where: { id: { in: mediaIds }, businessId, purpose: "PORTFOLIO" } });
  if (count !== new Set(mediaIds).size) throw new HttpError(422, "VALIDATION_FAILED", "Please review the highlighted fields.", { mediaIds: ["Upload the images again."] });
}

import "server-only";
import type { MemberRole } from "@lp/contracts";
import { db, HttpError, notFound, uuidParam } from "@/server/http";

const RANK: Record<MemberRole, number> = { STAFF: 1, MANAGER: 2, OWNER: 3 };

/**
 * Resource-level check for every partner route: the caller must hold an ACTIVE membership of the
 * business with at least `minRole`. Non-members get 404 so they cannot learn that the business exists.
 */
export async function requireMembership(userId: string, businessId: string, minRole: MemberRole = "STAFF") {
  uuidParam(businessId);
  const membership = await db().businessMember.findUnique({
    where: { businessId_userId: { businessId, userId } },
    include: { business: true },
  });
  if (!membership || membership.status !== "ACTIVE" || membership.business.status === "ARCHIVED") throw notFound();
  if (RANK[membership.role as MemberRole] < RANK[minRole]) {
    throw new HttpError(403, "INSUFFICIENT_ROLE", "Your role in this business does not allow this action.");
  }
  return membership;
}

/** Consumer-visible vendors: approved, active and published. */
export const listedBusinessWhere = { status: "ACTIVE", verificationStatus: "VERIFIED", publishedAt: { not: null } } as const;

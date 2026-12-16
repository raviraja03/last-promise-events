import "server-only";
import type { Me, MemberRole } from "@lp/contracts";
import { db, notFound } from "@/server/http";

const PERMISSIONS: Record<MemberRole, string[]> = {
  OWNER: ["business.edit", "services.manage", "portfolio.manage", "quotations.send", "bookings.manage", "verification.submit", "members.manage", "leads.view", "inbox.reply"],
  MANAGER: ["business.edit", "services.manage", "portfolio.manage", "quotations.send", "bookings.manage", "leads.view", "inbox.reply"],
  STAFF: ["leads.view", "inbox.reply"],
};
export const permissionsFor = (role: string) => PERMISSIONS[role as MemberRole] ?? [];

export async function buildMe(userId: string): Promise<Me> {
  const user = await db().user.findUnique({
    where: { id: userId },
    include: {
      profile: true,
      memberships: { where: { status: "ACTIVE" }, include: { business: { select: { id: true, displayName: true, slug: true, status: true, verificationStatus: true } } }, orderBy: { createdAt: "asc" } },
    },
  });
  if (!user) throw notFound();
  return {
    id: user.id,
    email: user.email,
    emailVerified: Boolean(user.emailVerifiedAt),
    platformRole: user.platformRole as Me["platformRole"],
    profile: {
      fullName: user.profile?.fullName ?? "",
      city: user.profile?.city ?? null,
      phone: user.phone,
      preferredContactMethod: (user.profile?.preferredContactMethod ?? "email") as Me["profile"]["preferredContactMethod"],
    },
    memberships: user.memberships.filter((m) => m.business.status !== "ARCHIVED").map((m) => ({
      businessId: m.business.id,
      businessName: m.business.displayName,
      businessSlug: m.business.slug,
      role: m.role as MemberRole,
      businessStatus: m.business.status as Me["memberships"][number]["businessStatus"],
      verificationStatus: m.business.verificationStatus as Me["memberships"][number]["verificationStatus"],
      permissions: permissionsFor(m.role),
    })),
  };
}

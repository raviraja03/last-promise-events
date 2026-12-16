import { randomBytes } from "node:crypto";
import { createBusinessSchema } from "@lp/contracts";
import { requireUser } from "@/server/auth/session";
import { db, json, notFound, readJson, route } from "@/server/http";
import { audit } from "@/server/notify";
import { rateLimit } from "@/server/request";
import { businessInclude, businessView } from "@/server/views";

const slugify = (name: string) => name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "vendor";

/** Open vendor applications: any verified user can create a business; it stays unlisted until an admin approves it. */
export const POST = route(async (request) => {
  const auth = await requireUser(request, { verified: true });
  const input = await readJson(request, createBusinessSchema);
  await rateLimit(`create-business:${auth.user.id}`, 5, 86400);
  const prisma = db();
  const category = await prisma.serviceCategory.count({ where: { id: input.primaryCategoryId, active: true } });
  if (!category) throw notFound("Category not found.");
  const base = slugify(input.displayName);
  const slug = (await prisma.business.count({ where: { slug: base } })) ? `${base}-${randomBytes(3).toString("hex")}` : base;
  const business = await prisma.business.create({
    data: {
      slug, displayName: input.displayName, primaryCategoryId: input.primaryCategoryId, city: input.city, serviceAreas: input.serviceAreas,
      description: input.description, contactEmail: input.contactEmail ?? auth.user.email, contactPhone: input.contactPhone,
      members: { create: { userId: auth.user.id, role: "OWNER" } },
    },
    include: businessInclude,
  });
  await audit({ actorUserId: auth.user.id, actorType: "USER", action: "business.created", entityType: "business", entityId: business.id });
  return json(businessView(business, "OWNER"), 201);
});

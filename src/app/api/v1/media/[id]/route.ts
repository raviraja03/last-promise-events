import { getAdminSession } from "@/lib/admin-auth";
import { authenticate } from "@/server/auth/session";
import { db, notFound, route, uuidParam } from "@/server/http";
import { getObject } from "@/server/storage";

/** Serves uploaded files. Private files (verification documents) only to the business's owners and to the website admin. */
export const GET = route<RouteContext<"/api/v1/media/[id]">>(async (request, context) => {
  const id = uuidParam((await context.params).id);
  const media = await db().mediaAsset.findUnique({ where: { id } });
  if (!media) throw notFound();
  if (media.visibility === "PRIVATE") {
    const admin = await getAdminSession();
    let allowed = Boolean(admin);
    if (!allowed && media.businessId) {
      const auth = await authenticate(request);
      allowed = Boolean(auth && (await db().businessMember.count({ where: { businessId: media.businessId, userId: auth.user.id, status: "ACTIVE", role: "OWNER" } })));
    }
    if (!allowed) throw notFound();
  }
  const bytes = await getObject(media.storageKey).catch(() => { throw notFound(); });
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": media.mimeType,
      "Content-Length": String(bytes.byteLength),
      "Cache-Control": media.visibility === "PUBLIC" ? "public, max-age=31536000, immutable" : "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Content-Disposition": "inline",
    },
  });
});

import { getAdminSession } from "@/lib/admin-auth";
import { requestHasSameOrigin } from "@/lib/enquiries/security";
import { decideVerification, verificationDecisionSchema } from "@/server/admin";
import { HttpError, noContent, readJson, route, uuidParam } from "@/server/http";

/** Website admin decision (cookie session + same-origin check, like the enquiry admin API). */
export const POST = route<RouteContext<"/api/admin/verifications/[id]">>(async (request, context) => {
  if (!requestHasSameOrigin(request)) throw new HttpError(403, "FORBIDDEN", "Request could not be verified.");
  const session = await getAdminSession();
  if (!session) throw new HttpError(401, "UNAUTHENTICATED", "Sign in to the admin area.");
  const id = uuidParam((await context.params).id);
  const input = await readJson(request, verificationDecisionSchema);
  await decideVerification(id, session.email, input);
  return noContent();
});
